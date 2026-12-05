import { z } from 'zod';
import { normalizeIco, normalizePhone } from './format';

const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

export const icoSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const ico = normalizeIco(v);
    if (!ico) {
      ctx.addIssue({ code: 'custom', message: 'Neplatné IČO' });
      return z.NEVER;
    }
    return ico;
  });

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Neplatné telefonní číslo' });
      return z.NEVER;
    }
    return p;
  })
  .nullable()
  .optional();

const emailOptional = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === '' ? null : v))
  .pipe(z.email().nullable())
  .nullable()
  .optional();

const isoDate = z.iso.date();

// ---------------------------------------------------------------- firmy

export const companyListInput = z.object({
  query: z.string().trim().max(100).optional(),
  scope: z.enum(['mine', 'all']).default('all'),
});

export const icoLookupInput = z.object({ ico: icoSchema });
export const registrySearchInput = z.object({ query: z.string().trim().min(2).max(100) });

export const createCompanyInput = z.union([
  z.object({ ico: icoSchema, ownerId: z.uuid().optional() }),
  /** Firma bez IČO (výjimečně – zahraniční, fyzická osoba bez IČO). */
  z.object({ name: z.string().trim().min(2).max(200), ownerId: z.uuid().optional() }),
]);

export const updateCompanyInput = z.object({
  id: z.uuid(),
  name: z.string().trim().min(2).max(200).optional(),
  website: optionalText(200),
  phone: phoneSchema,
  email: emailOptional,
  internalNote: optionalText(5000),
});

export const transferCompanyInput = z.object({ id: z.uuid(), ownerId: z.uuid() });
export const companyIdInput = z.object({ id: z.uuid() });

// ---------------------------------------------------------------- kontakty

export const contactFields = {
  firstName: optionalText(100),
  lastName: z.string().trim().min(1).max(100),
  position: optionalText(100),
  email: emailOptional,
  phone: phoneSchema,
  note: optionalText(2000),
  isPrimary: z.boolean().optional(),
};
export const createContactInput = z.object({ companyId: z.uuid(), ...contactFields });
export const updateContactInput = z.object({ id: z.uuid(), ...contactFields, lastName: contactFields.lastName.optional() });

// ---------------------------------------------------------------- služby

export const SERVICE_TYPES = ['mobile', 'data', 'internet', 'tv', 'other'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];
export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  mobile: 'Mobilní číslo',
  data: 'Datová SIM',
  internet: 'Internet',
  tv: 'TV',
  other: 'Ostatní',
};

export const OPERATORS = ['vodafone', 'o2', 't_mobile', 'other'] as const;
export type Operator = (typeof OPERATORS)[number];
export const OPERATOR_LABELS: Record<Operator, string> = {
  vodafone: 'Vodafone',
  o2: 'O2',
  t_mobile: 'T-Mobile',
  other: 'Jiný',
};

export const serviceFields = {
  type: z.enum(SERVICE_TYPES),
  phoneNumber: phoneSchema,
  iccid: optionalText(30),
  tariff: optionalText(200),
  userLabel: optionalText(200),
  /** Haléře měsíčně bez DPH. */
  monthlyPrice: z.number().int().min(0).max(100_000_000).nullable().optional(),
  operator: z.enum(OPERATORS),
  operatorOther: optionalText(100),
  commitmentEnd: isoDate.nullable().optional(),
  note: optionalText(2000),
};
export const createServiceInput = z.object({ companyId: z.uuid(), ...serviceFields });
export const updateServiceInput = z.object({
  id: z.uuid(),
  ...serviceFields,
  type: serviceFields.type.optional(),
  operator: serviceFields.operator.optional(),
});
export const serviceIdInput = z.object({ id: z.uuid() });

// ---------------------------------------------------------------- DTO

export interface CompanyListItem {
  id: string;
  name: string;
  ico: string | null;
  city: string | null;
  ownerId: string;
  ownerName: string;
  mobileCount: number;
  monthlyTotal: number;
  nextCommitmentEnd: string | null;
}

export interface RegistryPersonDto {
  firstName: string;
  lastName: string;
  role: string;
  since: string | null;
}

export interface ContactDto {
  id: string;
  firstName: string | null;
  lastName: string;
  position: string | null;
  email: string | null;
  phone: string | null;
  note: string | null;
  isPrimary: boolean;
}

export interface ServiceDto {
  id: string;
  type: ServiceType;
  phoneNumber: string | null;
  iccid: string | null;
  tariff: string | null;
  userLabel: string | null;
  monthlyPrice: number | null;
  operator: Operator;
  operatorOther: string | null;
  commitmentEnd: string | null;
  note: string | null;
}

export type RelationType = 'person' | 'address' | 'group' | 'emailDomain' | 'industry';
export const RELATION_LABELS: Record<RelationType, string> = {
  person: 'Stejná osoba',
  address: 'Stejná adresa',
  group: 'Skupina firem',
  emailDomain: 'Stejná e-mailová doména',
  industry: 'Stejný obor a kraj',
};

export interface RelatedCompanyDto {
  companyId: string;
  name: string;
  ico: string | null;
  ownerId: string;
  ownerName: string;
  type: RelationType;
  /** Čím jsou firmy propojené (jméno osoby, adresa, doména…). */
  detail: string;
}

export interface CompanyDetail {
  id: string;
  ico: string | null;
  dic: string | null;
  name: string;
  legalForm: string | null;
  addressText: string | null;
  city: string | null;
  region: string | null;
  primaryNace: string | null;
  primaryNaceName: string | null;
  employeeCategory: string | null;
  foundedOn: string | null;
  dissolvedOn: string | null;
  inInsolvency: boolean;
  website: string | null;
  phone: string | null;
  email: string | null;
  /** null = uživatel poznámku nesmí vidět. */
  internalNote: string | null;
  ownerId: string;
  ownerName: string;
  canEdit: boolean;
  aresSyncedAt: string | null;
  persons: RegistryPersonDto[];
  shareholders: { ico: string | null; name: string }[];
  contacts: ContactDto[];
  services: ServiceDto[];
  related: RelatedCompanyDto[];
}

export interface IcoLookupResult {
  existing: { id: string; name: string; ownerName: string } | null;
  registry: {
    ico: string;
    name: string;
    legalForm: string | null;
    address: string;
    employeeCategory: string | null;
    primaryNaceName: string | null;
    persons: RegistryPersonDto[];
    dissolvedOn: string | null;
  } | null;
}
