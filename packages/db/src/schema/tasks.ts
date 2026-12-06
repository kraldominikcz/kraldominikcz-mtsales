import { date, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { companies } from './customers';
import { deals } from './pipeline';

export const taskKindEnum = pgEnum('task_kind', ['manual', 'system', 'retention', 'backoffice']);
export const taskStatusEnum = pgEnum('task_status', ['open', 'done', 'cancelled']);

/**
 * Úkoly s termínem. Otevřený úkol u obchodu = jeho „další krok“ – otevřený obchod má vždy alespoň jeden.
 * Termín je kalendářní den (+ volitelně čas), počítá se v pražském čase a pracovních dnech.
 */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    note: text('note'),
    dueDate: date('due_date').notNull(),
    /** „HH:MM“ nebo null (celý den). */
    dueTime: text('due_time'),
    assigneeId: uuid('assignee_id')
      .notNull()
      .references(() => users.id),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    dealId: uuid('deal_id').references(() => deals.id, { onDelete: 'cascade' }),
    kind: taskKindEnum('kind').notNull().default('manual'),
    status: taskStatusEnum('status').notNull().default('open'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }),
    /** Připomínka před termínem s časem už odešla. */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('tasks_assignee_idx').on(t.assigneeId, t.status, t.dueDate),
    index('tasks_deal_idx').on(t.dealId, t.status),
    index('tasks_company_idx').on(t.companyId),
  ],
);
