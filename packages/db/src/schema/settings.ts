import { integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';

/** Týdenní cíle aktivit obchodníka (SPEC 6.4.1 bod 8). Chybí-li řádek, platí výchozí z nastavení. */
export const activityTargets = pgTable('activity_targets', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  calls: integer('calls').notNull(),
  meetings: integer('meetings').notNull(),
  offers: integer('offers').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** Nastavení aplikace (klíč → JSON), mění manažer. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
