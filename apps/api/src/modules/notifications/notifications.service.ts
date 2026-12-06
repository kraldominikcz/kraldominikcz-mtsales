import { TRPCError } from '@trpc/server';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { notificationPrefs, notifications, pushSubscriptions, users } from '@mtsales/db';
import { canNotify } from '@mtsales/domain';
import type { MailMessage, PushMessage } from '@mtsales/integrations';
import { cs, type NotificationDto, type NotificationKind, type NotificationPrefsDto, type NotificationSetupDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import { emailLayout, esc } from './email';

export interface NotifyInput {
  kind: NotificationKind;
  /** Text v aplikaci (zvonek) – smí obsahovat názvy firem. */
  title: string;
  body: string;
  url: string | null;
  /** Text push zprávy – BEZ osobních údajů (ARCHITECTURE 6). null = bez push. */
  push: { title: string; body: string } | null;
  /** true = jednoduchý e-mail z title/body; objekt = vlastní e-mail; false/null = bez e-mailu. */
  email: boolean | null | Pick<MailMessage, 'subject' | 'html' | 'text'>;
  /** Zabrání dvojímu odeslání (např. stejné eskalace). */
  dedupeKey?: string;
}

const DEFAULT_PREFS: NotificationPrefsDto = { push: true, email: true, morningDigest: true, eveningDigest: true };
/** Po tolika neúspěšných pokusech se odběr push zahodí. */
const MAX_PUSH_FAILURES = 5;

/**
 * Upozornění (ARCHITECTURE 4 – modul `notifications`): zvonek v aplikaci + web push + e-mail.
 * O víkendech a svátcích se push ani e-mail neposílá (SPEC 6.4); upozornění zůstane v aplikaci.
 * Do logu nikdy nejde obsah zprávy ani adresa (jen ID).
 */
export class NotificationsService {
  constructor(private readonly deps: AppDeps) {}

  private get db() {
    return this.deps.db;
  }

  async prefs(userId: string): Promise<NotificationPrefsDto> {
    const row = await this.db.query.notificationPrefs.findFirst({ where: eq(notificationPrefs.userId, userId) });
    return row ? { push: row.push, email: row.email, morningDigest: row.morningDigest, eveningDigest: row.eveningDigest } : DEFAULT_PREFS;
  }

  /** Vytvoří upozornění a doručí ho. Vrací id, nebo null, pokud už stejné (dedupeKey) existuje. */
  async notify(userId: string, input: NotifyInput): Promise<string | null> {
    const now = this.deps.now();
    const [row] = await this.db
      .insert(notifications)
      .values({ userId, kind: input.kind, title: input.title, body: input.body, url: input.url, dedupeKey: input.dedupeKey ?? null, createdAt: now })
      .onConflictDoNothing({ target: notifications.dedupeKey })
      .returning({ id: notifications.id });
    if (!row) return null;
    if (!canNotify(now, 'internal')) return row.id;
    const user = await this.db.query.users.findFirst({ where: eq(users.id, userId), columns: { email: true, isActive: true } });
    if (!user?.isActive) return row.id;

    const prefs = await this.prefs(userId);
    const url = input.url ?? '/';
    if (prefs.push && input.push && this.deps.push.configured) {
      const delivered = await this.pushToUser(userId, { ...input.push, url, tag: input.kind });
      if (delivered > 0) await this.db.update(notifications).set({ pushedAt: now }).where(eq(notifications.id, row.id));
    }
    if (prefs.email && input.email) {
      {
        const link = new URL(url, this.deps.config.APP_PUBLIC_URL).toString();
        const message =
          input.email === true
            ? {
                subject: input.title,
                html: emailLayout({ title: input.title, bodyHtml: `<p>${esc(input.body)}</p>`, buttonUrl: link }),
                text: `${input.body}\n\n${link}`,
              }
            : input.email;
        try {
          await this.deps.mail.send({ to: user.email, ...message });
          if (this.deps.mail.configured) await this.db.update(notifications).set({ emailedAt: now }).where(eq(notifications.id, row.id));
        } catch {
          // Selhání e-mailu nesmí zastavit ostatní upozornění; zůstává v aplikaci.
        }
      }
    }
    return row.id;
  }

  /** Pošle push na všechna zařízení uživatele; neplatné odběry smaže. Vrací počet doručení. */
  async pushToUser(userId: string, message: PushMessage): Promise<number> {
    const subs = await this.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    let delivered = 0;
    for (const s of subs) {
      const result = await this.deps.push.send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, message);
      if (result === 'sent') {
        delivered++;
        await this.db.update(pushSubscriptions).set({ lastSuccessAt: this.deps.now(), failureCount: 0 }).where(eq(pushSubscriptions.id, s.id));
      } else if (result === 'gone' || s.failureCount + 1 >= MAX_PUSH_FAILURES) {
        await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      } else {
        await this.db.update(pushSubscriptions).set({ failureCount: s.failureCount + 1 }).where(eq(pushSubscriptions.id, s.id));
      }
    }
    return delivered;
  }

  // ---------------------------------------------------------------- zvonek

  async list(user: AuthUser): Promise<NotificationDto[]> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      url: r.url,
      createdAt: r.createdAt.toISOString(),
      read: r.readAt !== null,
    }));
  }

  async unreadCount(user: AuthUser): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return row?.n ?? 0;
  }

  async markRead(user: AuthUser, ids?: string[]) {
    await this.db
      .update(notifications)
      .set({ readAt: this.deps.now() })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt), ids ? inArray(notifications.id, ids) : undefined));
    return { ok: true as const };
  }

  /** Vyřešená věc (např. zapsaný hovor) – její upozornění už nemá svítit jako nepřečtené. */
  async markReadByKey(dedupeKey: string) {
    await this.db
      .update(notifications)
      .set({ readAt: this.deps.now() })
      .where(and(eq(notifications.dedupeKey, dedupeKey), isNull(notifications.readAt)));
  }

  // ---------------------------------------------------------------- nastavení a zařízení

  async setup(user: AuthUser): Promise<NotificationSetupDto> {
    const devices = await this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, user.id))
      .orderBy(desc(pushSubscriptions.createdAt));
    return {
      prefs: await this.prefs(user.id),
      devices: devices.map((d) => ({
        id: d.id,
        label: d.label,
        endpoint: d.endpoint,
        createdAt: d.createdAt.toISOString(),
        lastSuccessAt: d.lastSuccessAt?.toISOString() ?? null,
      })),
      vapidPublicKey: this.deps.push.publicKey,
      emailConfigured: this.deps.mail.configured,
    };
  }

  async savePrefs(user: AuthUser, prefs: NotificationPrefsDto) {
    await this.db
      .insert(notificationPrefs)
      .values({ userId: user.id, ...prefs })
      .onConflictDoUpdate({ target: notificationPrefs.userId, set: prefs });
    return this.setup(user);
  }

  /** Uloží odběr push tohoto zařízení (endpoint je jedinečný – při přihlášení jiného uživatele se přepíše). */
  async subscribe(user: AuthUser, input: { endpoint: string; keys: { p256dh: string; auth: string }; label?: string }) {
    const values = { userId: user.id, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, label: input.label ?? null, failureCount: 0 };
    await this.db.insert(pushSubscriptions).values(values).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
    return this.setup(user);
  }

  async unsubscribe(user: AuthUser, endpoint: string) {
    await this.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), eq(pushSubscriptions.endpoint, endpoint)));
    return this.setup(user);
  }

  async removeDevice(user: AuthUser, id: string) {
    await this.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), eq(pushSubscriptions.id, id)));
    return this.setup(user);
  }

  /** Zkušební upozornění – i o víkendu, je to na žádost uživatele. */
  async sendTest(user: AuthUser): Promise<{ delivered: number }> {
    if (!this.deps.push.configured) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: cs.notifications.pushNotConfigured });
    const delivered = await this.pushToUser(user.id, { title: 'mtSALES', body: cs.notifications.testBody, url: '/', tag: 'test' });
    return { delivered };
  }
}
