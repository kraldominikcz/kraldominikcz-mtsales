import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { companies, contacts } from './customers';
import { deals } from './pipeline';

export const activityTypeEnum = pgEnum('activity_type', ['call', 'meeting', 'email', 'offer', 'referral', 'note']);

/**
 * Aktivity (historie): hovory, schůzky, e-maily, odeslané nabídky, doporučení, poznámky.
 * Posun obchodu do další fáze vyžaduje aktivitu u firmy po posledním posunu (SPEC 6.4.1).
 */
export const activities = pgTable(
  'activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: activityTypeEnum('type').notNull(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    dealId: uuid('deal_id').references(() => deals.id, { onDelete: 'set null' }),
    contactId: uuid('contact_id').references(() => contacts.id, { onDelete: 'set null' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    durationMin: integer('duration_min'),
    /** Výsledek hovoru: reached | not_reached | callback | … (volný kód). */
    outcome: text('outcome'),
    note: text('note'),
    /** U doporučení: doporučená firma (SPEC 6.4.3). */
    referredCompanyId: uuid('referred_company_id').references(() => companies.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activities_company_idx').on(t.companyId, t.occurredAt),
    index('activities_user_idx').on(t.userId, t.occurredAt),
    index('activities_deal_idx').on(t.dealId),
  ],
);
