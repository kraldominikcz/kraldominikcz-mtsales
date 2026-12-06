import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { activities } from './activities';
import { users } from './auth';
import { companies, contacts } from './customers';

export const callAttemptStatusEnum = pgEnum('call_attempt_status', ['pending', 'logged', 'dismissed']);

/**
 * Pokus o hovor (klik na číslo v aplikaci). Dokud není zapsaný jako aktivita, „visí“ (SPEC 6.6, 6.4.1 bod 4):
 * po 15 minutách připomínka, večer v přehledu, ve skóre disciplíny.
 */
export const callAttempts = pgTable(
  'call_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
    /** Volané číslo ve tvaru +420… */
    phone: text('phone').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    status: callAttemptStatusEnum('status').notNull().default('pending'),
    activityId: uuid('activity_id').references(() => activities.id, { onDelete: 'set null' }),
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [index('call_attempts_user_idx').on(t.userId, t.status, t.startedAt)],
);
