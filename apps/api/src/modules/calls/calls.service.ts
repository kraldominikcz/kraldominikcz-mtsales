import { TRPCError } from '@trpc/server';
import { and, asc, eq, lte } from 'drizzle-orm';
import { callAttempts, companies, contacts } from '@mtsales/db';
import { CALL_REMINDER_MINUTES, callReminderDue } from '@mtsales/domain';
import { cs, normalizePhone, type CallAttemptDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { AuditService } from '../audit/audit.service';
import type { CustomersService } from '../customers/customers.service';
import type { NotificationsService } from '../notifications/notifications.service';

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });

/**
 * Volání (SPEC 6.6, ARCHITECTURE 7): klik na číslo založí pokus o hovor; dokud ho obchodník nezapíše,
 * „visí“ – připomínka po 15 minutách, večerní přehled, skóre disciplíny.
 * Pozn.: názvy firem a kontaktů se jen čtou pro zobrazení (ADR A13).
 */
export class CallsService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  /** Klik na číslo: jen u firmy, kterou smí obchodník upravovat (jinak by hovor nešel zapsat). */
  async start(user: AuthUser, input: { companyId: string; contactId?: string | null; phone: string }): Promise<{ id: string }> {
    const company = await this.customers.assertCanEdit(user, input.companyId);
    if (input.contactId) {
      const contact = await this.db.query.contacts.findFirst({ where: eq(contacts.id, input.contactId) });
      if (!contact || contact.companyId !== company.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Kontakt nepatří k této firmě.' });
    }
    const phone = normalizePhone(input.phone);
    if (!phone) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Neplatné telefonní číslo.' });
    const [row] = await this.db
      .insert(callAttempts)
      .values({ userId: user.id, companyId: company.id, contactId: input.contactId ?? null, phone, startedAt: this.deps.now() })
      .returning({ id: callAttempts.id });
    await this.audit.record({ actorUserId: user.id, action: 'call.start', entityType: 'call_attempt', entityId: row!.id, metadata: { companyId: company.id } });
    return { id: row!.id };
  }

  private async dto(where: ReturnType<typeof and>): Promise<CallAttemptDto[]> {
    const rows = await this.db
      .select({ a: callAttempts, companyName: companies.name, first: contacts.firstName, last: contacts.lastName })
      .from(callAttempts)
      .innerJoin(companies, eq(companies.id, callAttempts.companyId))
      .leftJoin(contacts, eq(contacts.id, callAttempts.contactId))
      .where(where)
      .orderBy(asc(callAttempts.startedAt))
      .limit(100);
    return rows.map((r) => ({
      id: r.a.id,
      companyId: r.a.companyId,
      companyName: r.companyName,
      contactId: r.a.contactId,
      contactName: r.last ? [r.first, r.last].filter(Boolean).join(' ') : null,
      phone: r.a.phone,
      startedAt: r.a.startedAt.toISOString(),
    }));
  }

  /** Nezapsané hovory: pokusy starší 15 minut (mladší jsou „právě probíhající“). */
  unlogged(userId: string): Promise<CallAttemptDto[]> {
    const before = new Date(this.deps.now().getTime() - CALL_REMINDER_MINUTES * 60_000);
    return this.dto(and(eq(callAttempts.userId, userId), eq(callAttempts.status, 'pending'), lte(callAttempts.startedAt, before)));
  }

  /** Všechny čekající pokusy (včetně čerstvých) – po návratu do aplikace se nabídne zápis. */
  pending(userId: string): Promise<CallAttemptDto[]> {
    return this.dto(and(eq(callAttempts.userId, userId), eq(callAttempts.status, 'pending')));
  }

  countUnlogged = async (userId: string): Promise<number> => (await this.unlogged(userId)).length;

  private async own(user: AuthUser, id: string) {
    const row = await this.db.query.callAttempts.findFirst({ where: eq(callAttempts.id, id) });
    if (!row || row.userId !== user.id) throw notFound();
    return row;
  }

  /** Pro modul aktivit: zápis hovoru smí jen ten, kdo volal, a k téže firmě. */
  assertLinkable = async (userId: string, attemptId: string, companyId: string) => {
    const row = await this.db.query.callAttempts.findFirst({ where: eq(callAttempts.id, attemptId) });
    if (!row || row.userId !== userId) throw notFound();
    if (row.companyId !== companyId) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Hovor patří k jiné firmě.' });
    if (row.status !== 'pending') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Hovor už je zapsaný.' });
  };

  link = async (attemptId: string, activityId: string) => {
    await this.db
      .update(callAttempts)
      .set({ status: 'logged', activityId, resolvedAt: this.deps.now() })
      .where(eq(callAttempts.id, attemptId));
    await this.notifications.markReadByKey(`call:${attemptId}`);
  };

  /** Omylem kliknuté číslo / hovor, který se neuskutečnil. */
  async dismiss(user: AuthUser, id: string) {
    const row = await this.own(user, id);
    if (row.status !== 'pending') return { ok: true as const };
    await this.db.update(callAttempts).set({ status: 'dismissed', resolvedAt: this.deps.now() }).where(eq(callAttempts.id, id));
    await this.notifications.markReadByKey(`call:${id}`);
    await this.audit.record({ actorUserId: user.id, action: 'call.dismiss', entityType: 'call_attempt', entityId: id });
    return { ok: true as const };
  }

  /** Plánovač: připomínka nezapsaného hovoru (jednou, 15 min po kliknutí, jen v pracovní den). */
  async remindUnlogged(now: Date): Promise<number> {
    const rows = await this.db
      .select({ a: callAttempts, companyName: companies.name })
      .from(callAttempts)
      .innerJoin(companies, eq(companies.id, callAttempts.companyId))
      .where(and(eq(callAttempts.status, 'pending'), lte(callAttempts.startedAt, new Date(now.getTime() - CALL_REMINDER_MINUTES * 60_000))));
    let sent = 0;
    for (const { a, companyName } of rows) {
      if (!callReminderDue(a, now)) continue;
      await this.notifications.notify(a.userId, {
        kind: 'call_unlogged',
        title: 'Zapište hovor',
        body: `Hovor s firmou ${companyName} zatím není zapsaný.`,
        url: '/?zapsat=' + a.id,
        push: { title: 'Zapište hovor', body: 'Máte nezapsaný hovor – zapište výsledek a další krok.' },
        email: true,
        dedupeKey: `call:${a.id}`,
      });
      await this.db.update(callAttempts).set({ remindedAt: now }).where(eq(callAttempts.id, a.id));
      sent++;
    }
    return sent;
  }
}
