import { boolean, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';

export const notificationKindEnum = pgEnum('notification_kind', [
  'digest',
  'escalation',
  'task_due',
  'call_unlogged',
  'info',
]);

/**
 * Upozornění pro uživatele (zvonek v aplikaci) + stav doručení push a e-mailem.
 * Text push zprávy je bez osobních údajů (ARCHITECTURE 6); podrobnosti jsou až v aplikaci.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: notificationKindEnum('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** Cesta v aplikaci, kam upozornění vede (např. /obchody/…). */
    url: text('url'),
    /** Brání dvojímu odeslání (např. „escalation:<úkol>:<manažer>“). */
    dedupeKey: text('dedupe_key').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
    pushedAt: timestamp('pushed_at', { withTimezone: true }),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)],
);

/** Odběr web push (jedno zařízení / prohlížeč). */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** Popis zařízení pro uživatele (např. „iPhone – Safari“). */
    label: text('label'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    failureCount: integer('failure_count').notNull().default(0),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
);

/** Nastavení upozornění uživatele. Chybí-li řádek, platí výchozí (vše zapnuto). */
export const notificationPrefs = pgTable('notification_prefs', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  push: boolean('push').notNull().default(true),
  email: boolean('email').notNull().default(true),
  morningDigest: boolean('morning_digest').notNull().default(true),
  eveningDigest: boolean('evening_digest').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const digestKindEnum = pgEnum('digest_kind', ['morning', 'evening']);

/** Ranní a večerní přehled (SPEC 6.4.2) – obsah pro zobrazení v aplikaci; jeden na uživatele, druh a den. */
export const digestRuns = pgTable(
  'digest_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: digestKindEnum('kind').notNull(),
    day: date('day').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('digest_runs_user_kind_day').on(t.userId, t.kind, t.day)],
);

/** Plánovač: každý běh úlohy v daném termínu („slotu“) jen jednou, i při více instancích serveru. */
export const jobRuns = pgTable(
  'job_runs',
  {
    job: text('job').notNull(),
    slot: text('slot').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    error: text('error'),
  },
  (t) => [primaryKey({ columns: [t.job, t.slot] })],
);
