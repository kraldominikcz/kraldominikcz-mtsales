import { TRPCError } from '@trpc/server';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { activities, companies, contacts, deals, users } from '@mtsales/db';
import { canEditCompany, weekBounds } from '@mtsales/domain';
import { cs, type ActivityDto, type ActivityType, type CompanyHistoryDto, type NextStepInput } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { AuditService } from '../audit/audit.service';
import type { CustomersService } from '../customers/customers.service';
import type { TasksService } from '../tasks/tasks.service';

/** Najde obchod (id, firma, vlastník) – dodává modul pipeline. */
export type DealLookup = (dealId: string) => Promise<{ id: string; companyId: string; ownerId: string } | null>;

/** Propojení zápisu hovoru s pokusem o hovor – dodává modul calls. */
export interface CallLink {
  assertLinkable(userId: string, attemptId: string, companyId: string): Promise<void>;
  link(attemptId: string, activityId: string): Promise<void>;
}

export interface ActivityCounts {
  calls: number;
  reached: number;
  meetings: number;
  emails: number;
  offers: number;
  referrals: number;
  notes: number;
}

/** Aktivity = historie kontaktu se zákazníkem (SPEC 6.1, 6.4). */
export class ActivitiesService {
  private dealLookup: DealLookup = async () => null;
  private callLink: CallLink | null = null;

  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly customers: CustomersService,
    private readonly tasks: TasksService,
  ) {}

  setDealLookup(fn: DealLookup) {
    this.dealLookup = fn;
  }

  setCallLink(link: CallLink) {
    this.callLink = link;
  }

  private get db() {
    return this.deps.db;
  }

  async create(
    user: AuthUser,
    input: {
      type: ActivityType;
      companyId: string;
      dealId?: string | null;
      contactId?: string | null;
      occurredAt?: string;
      durationMin?: number | null;
      outcome?: string | null;
      note?: string | null;
      referredCompanyId?: string | null;
      callAttemptId?: string;
      nextStep?: NextStepInput;
    },
  ): Promise<{ id: string }> {
    const company = await this.customers.assertCanEdit(user, input.companyId);
    let deal: Awaited<ReturnType<DealLookup>> = null;
    if (input.dealId) {
      deal = await this.dealLookup(input.dealId);
      if (!deal || deal.companyId !== company.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Obchod nepatří k této firmě.' });
    }
    if (input.contactId) {
      const contact = await this.db.query.contacts.findFirst({ where: eq(contacts.id, input.contactId) });
      if (!contact || contact.companyId !== company.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Kontakt nepatří k této firmě.' });
    }
    if (input.callAttemptId) {
      if (input.type !== 'call' || !this.callLink) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Ke kliknutí na číslo jde zapsat jen hovor.' });
      await this.callLink.assertLinkable(user.id, input.callAttemptId, company.id);
    }
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : this.deps.now();
    if (occurredAt.getTime() > this.deps.now().getTime() + 5 * 60_000) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Aktivitu nejde zapsat do budoucna – naplánujte ji jako úkol.' });
    }
    const [row] = await this.db
      .insert(activities)
      .values({
        type: input.type,
        companyId: company.id,
        dealId: input.dealId ?? null,
        contactId: input.contactId ?? null,
        userId: user.id,
        occurredAt,
        durationMin: input.durationMin ?? null,
        outcome: input.type === 'call' ? (input.outcome ?? null) : null,
        note: input.note ?? null,
        referredCompanyId: input.type === 'referral' ? (input.referredCompanyId ?? null) : null,
        createdAt: this.deps.now(),
      })
      .returning({ id: activities.id });
    await this.audit.record({
      actorUserId: user.id,
      action: 'activity.create',
      entityType: 'activity',
      entityId: row!.id,
      metadata: { type: input.type, companyId: company.id },
    });
    if (input.callAttemptId) await this.callLink!.link(input.callAttemptId, row!.id);
    if (input.nextStep) {
      if (deal) await this.tasks.createNextStep(user, deal, input.nextStep);
      else
        await this.tasks.create(user, {
          title: input.nextStep.title,
          dueDate: input.nextStep.dueDate,
          dueTime: input.nextStep.dueTime ?? null,
          companyId: company.id,
        });
    }
    return { id: row!.id };
  }

  /** Byla u firmy zapsána aktivita po daném okamžiku? (pravidlo posunu fáze) */
  async hasActivitySince(companyId: string, since: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ id: activities.id })
      .from(activities)
      .where(and(eq(activities.companyId, companyId), gt(activities.createdAt, since)))
      .limit(1);
    return Boolean(row);
  }

  /** Historie firmy. Kolega bez oprávnění vidí jen datum poslední aktivity (SPEC 5.1). */
  async companyHistory(user: AuthUser, companyId: string): Promise<CompanyHistoryDto> {
    const company = await this.customers.getRow(companyId);
    const [last] = await this.db
      .select({ at: sql<string>`max(${activities.occurredAt})` })
      .from(activities)
      .where(eq(activities.companyId, companyId));
    const lastActivityAt = last?.at ? new Date(last.at).toISOString() : null;
    if (!canEditCompany(user, company)) return { canSeeDetails: false, lastActivityAt, activities: [], tasks: [] };

    const referred = sql`(select name from ${companies} rc where rc.id = ${activities.referredCompanyId})`;
    const rows = await this.db
      .select({
        a: activities,
        userName: users.name,
        dealTitle: deals.title,
        contactFirst: contacts.firstName,
        contactLast: contacts.lastName,
        referredName: sql<string | null>`${referred}`,
      })
      .from(activities)
      .innerJoin(users, eq(users.id, activities.userId))
      .leftJoin(deals, eq(deals.id, activities.dealId))
      .leftJoin(contacts, eq(contacts.id, activities.contactId))
      .where(eq(activities.companyId, companyId))
      .orderBy(desc(activities.occurredAt))
      .limit(300);
    const list: ActivityDto[] = rows.map((r) => ({
      id: r.a.id,
      type: r.a.type,
      occurredAt: r.a.occurredAt.toISOString(),
      userId: r.a.userId,
      userName: r.userName,
      dealId: r.a.dealId,
      dealTitle: r.dealTitle,
      contactName: r.contactLast ? [r.contactFirst, r.contactLast].filter(Boolean).join(' ') : null,
      durationMin: r.a.durationMin,
      outcome: r.a.outcome,
      note: r.a.note,
      referredCompanyId: r.a.referredCompanyId,
      referredCompanyName: r.referredName,
    }));
    return { canSeeDetails: true, lastActivityAt, activities: list, tasks: await this.tasks.forCompany(companyId) };
  }

  /** Počty aktivit uživatele v aktuálním týdnu (pražský čas) – pro týdenní cíle. */
  async weekCounts(userId: string): Promise<{ calls: number; meetings: number; offers: number }> {
    const { monday, sunday } = weekBounds(this.deps.now());
    const rows = await this.db
      .select({ type: activities.type, n: sql<number>`count(*)::int` })
      .from(activities)
      .where(
        and(
          eq(activities.userId, userId),
          sql`(${activities.occurredAt} at time zone 'Europe/Prague')::date between ${monday}::date and ${sunday}::date`,
        ),
      )
      .groupBy(activities.type);
    const get = (t: ActivityType) => rows.find((r) => r.type === t)?.n ?? 0;
    return { calls: get('call'), meetings: get('meeting'), offers: get('offer') };
  }

  /** Počty aktivit uživatele podle typu za pražské dny `from`–`to` (včetně) – přehledy a souhrny. */
  async countsBetween(userId: string, from: string, to: string): Promise<ActivityCounts> {
    const rows = await this.db
      .select({ type: activities.type, outcome: activities.outcome, n: sql<number>`count(*)::int` })
      .from(activities)
      .where(
        and(
          eq(activities.userId, userId),
          sql`(${activities.occurredAt} at time zone 'Europe/Prague')::date between ${from}::date and ${to}::date`,
        ),
      )
      .groupBy(activities.type, activities.outcome);
    const sum = (t: ActivityType) => rows.filter((r) => r.type === t).reduce((a, r) => a + r.n, 0);
    return {
      calls: sum('call'),
      reached: rows.filter((r) => r.type === 'call' && r.outcome === 'reached').reduce((a, r) => a + r.n, 0),
      meetings: sum('meeting'),
      emails: sum('email'),
      offers: sum('offer'),
      referrals: sum('referral'),
      notes: sum('note'),
    };
  }

  /** Poslední aktivita u každé z firem (pro obchody „bez aktivity déle než X dní“). */
  async lastActivityByCompany(companyIds: string[]): Promise<Map<string, Date>> {
    const map = new Map<string, Date>();
    if (companyIds.length === 0) return map;
    const rows = await this.db
      .select({ companyId: activities.companyId, at: sql<string>`max(${activities.occurredAt})` })
      .from(activities)
      .where(inArray(activities.companyId, companyIds))
      .groupBy(activities.companyId);
    for (const r of rows) map.set(r.companyId, new Date(r.at));
    return map;
  }
}
