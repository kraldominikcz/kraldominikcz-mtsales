import { bigint, date, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';
import { companies } from './customers';

export const serviceTypeEnum = pgEnum('service_type', ['mobile', 'data', 'internet', 'tv', 'other']);
export const operatorEnum = pgEnum('operator', ['vodafone', 'o2', 't_mobile', 'other']);

/**
 * Služby zákazníka (SPEC 6.2): čísla/SIM, internet, TV a další – u Vodafonu i u konkurence.
 * Cena v haléřích bez DPH měsíčně. Konec závazku = základ pro retenci (fáze 2).
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    type: serviceTypeEnum('type').notNull(),
    /** Telefonní číslo (+420…) u mobilních služeb. */
    phoneNumber: text('phone_number'),
    iccid: text('iccid'),
    tariff: text('tariff'),
    /** Kdo službu používá (jméno uživatele SIM, pobočka…). */
    userLabel: text('user_label'),
    monthlyPrice: bigint('monthly_price', { mode: 'number' }),
    operator: operatorEnum('operator').notNull(),
    operatorOther: text('operator_other'),
    commitmentEnd: date('commitment_end'),
    note: text('note'),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('services_company_idx').on(t.companyId),
    index('services_commitment_idx').on(t.commitmentEnd),
    index('services_phone_idx').on(t.phoneNumber),
  ],
);
