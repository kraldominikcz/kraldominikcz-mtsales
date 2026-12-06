import { date, integer, jsonb, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';

/** Denní snímek skóre disciplíny (v 17:00) – historie pro grafy (SPEC 6.12.1) a týdenní souhrn. */
export const disciplineSnapshots = pgTable(
  'discipline_snapshots',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    score: integer('score').notNull(),
    /** { nextSteps, overdue, calls, activity } v procentech. */
    parts: jsonb('parts').notNull(),
    /** Týdenní plnění k danému dni. */
    weekly: jsonb('weekly').notNull(),
    overdueTasks: integer('overdue_tasks').notNull(),
    openDeals: integer('open_deals').notNull(),
    unloggedCalls: integer('unlogged_calls').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
