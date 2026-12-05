import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Firma (zákazník nebo lead). Jedna firma = jedno IČO, žádné duplicity mezi obchodníky (SPEC 5.1). */
export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ico: text('ico'),
    dic: text('dic'),
    name: text('name').notNull(),
    legalFormCode: text('legal_form_code'),
    legalForm: text('legal_form'),
    addressText: text('address_text'),
    street: text('street'),
    city: text('city'),
    postalCode: text('postal_code'),
    region: text('region'),
    district: text('district'),
    /** Kód adresního místa RÚIAN – propojení firem na stejné adrese. */
    addressPointCode: bigint('address_point_code', { mode: 'number' }),
    naceCodes: text('nace_codes').array().notNull().default(sql`'{}'::text[]`),
    primaryNace: text('primary_nace'),
    employeeCategoryCode: text('employee_category_code'),
    foundedOn: date('founded_on'),
    dissolvedOn: date('dissolved_on'),
    inInsolvency: boolean('in_insolvency').notNull().default(false),
    /** Obecné kontakty firmy (ústředna, info@, web). */
    website: text('website'),
    phone: text('phone'),
    email: text('email'),
    /** Interní poznámka – vidí jen vlastník a manažeři (SPEC 5.1). */
    internalNote: text('internal_note'),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    aresSyncedAt: timestamp('ares_synced_at', { withTimezone: true }),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('companies_ico_unique').on(t.ico).where(sql`${t.ico} is not null`),
    index('companies_owner_idx').on(t.ownerId),
    index('companies_address_point_idx').on(t.addressPointCode),
  ],
);

/**
 * Osoby z veřejného rejstříku (jednatelé, společníci, …).
 * Datum narození se NEUKLÁDÁ – jen otisk `personKey` (SHA-256 ze jména a data narození) pro propojení
 * stejné osoby napříč firmami.
 */
export const companyPersons = pgTable(
  'company_persons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    role: text('role').notNull(),
    since: date('since'),
    personKey: text('person_key').notNull(),
    source: text('source').notNull().default('ares'),
  },
  (t) => [index('company_persons_company_idx').on(t.companyId), index('company_persons_key_idx').on(t.personKey)],
);

/** Firemní společníci (skupiny firem). */
export const companyShareholders = pgTable(
  'company_shareholders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    shareholderIco: text('shareholder_ico'),
    shareholderName: text('shareholder_name').notNull(),
  },
  (t) => [index('company_shareholders_company_idx').on(t.companyId), index('company_shareholders_ico_idx').on(t.shareholderIco)],
);

/** Kontaktní osoby u firmy. */
export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    firstName: text('first_name'),
    lastName: text('last_name').notNull(),
    position: text('position'),
    email: text('email'),
    phone: text('phone'),
    note: text('note'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('contacts_company_idx').on(t.companyId), index('contacts_email_idx').on(sql`lower(${t.email})`)],
);
