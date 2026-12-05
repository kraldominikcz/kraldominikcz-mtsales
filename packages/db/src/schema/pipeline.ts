import { bigint, boolean, date, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { companies } from './customers';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const stageKindEnum = pgEnum('stage_kind', ['open', 'won', 'lost']);

/** Fáze pipeline – upravitelné manažerem (SPEC 6.3). Uzavřené fáze: jedna „won“ a jedna „lost“. */
export const pipelineStages = pgTable('pipeline_stages', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
  kind: stageKindEnum('kind').notNull().default('open'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
});

/** Důvody prohry – povinné u prohraného obchodu. */
export const lostReasons = pgTable('lost_reasons', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const dealSourceEnum = pgEnum('deal_source', ['manual', 'referral', 'web', 'retention']);

export const deals = pgTable(
  'deals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    stageId: uuid('stage_id')
      .notNull()
      .references(() => pipelineStages.id),
    /** Kdy se obchod naposledy posunul – aktivita musí být novější (pravidlo posunu fáze). */
    stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }).notNull().defaultNow(),
    expectedCloseDate: date('expected_close_date'),
    lostReasonId: uuid('lost_reason_id').references(() => lostReasons.id),
    lostNote: text('lost_note'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    source: dealSourceEnum('source').notNull().default('manual'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('deals_company_idx').on(t.companyId), index('deals_owner_idx').on(t.ownerId), index('deals_stage_idx').on(t.stageId)],
);

export const dealItemCategoryEnum = pgEnum('deal_item_category', ['mobile_tariff', 'sim', 'data', 'internet', 'tv', 'other']);

/** Produkty v obchodě – zatím kategorie + ručně zadaná cena (ceník Vodafone později). */
export const dealItems = pgTable(
  'deal_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    category: dealItemCategoryEnum('category').notNull(),
    name: text('name'),
    quantity: integer('quantity').notNull().default(1),
    /** Haléře měsíčně bez DPH za kus. */
    unitPrice: bigint('unit_price', { mode: 'number' }).notNull().default(0),
    note: text('note'),
  },
  (t) => [index('deal_items_deal_idx').on(t.dealId)],
);

export const dealStageHistory = pgTable(
  'deal_stage_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    fromStageId: uuid('from_stage_id').references(() => pipelineStages.id),
    toStageId: uuid('to_stage_id')
      .notNull()
      .references(() => pipelineStages.id),
    changedById: uuid('changed_by_id').references(() => users.id, { onDelete: 'set null' }),
    changedAt: createdAt(),
  },
  (t) => [index('deal_stage_history_deal_idx').on(t.dealId)],
);
