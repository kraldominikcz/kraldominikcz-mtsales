import { createHmac } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  companies,
  companyPersons,
  companyShareholders,
  contacts,
  services,
  userRoles,
  users,
} from '@mtsales/db';
import { canEditCompany, canSeeInternalNote, naceDivision, toPragueDate } from '@mtsales/domain';
import {
  employeeCategoryName,
  naceName,
  RegistryUnavailableError,
  type RegistryCompany,
} from '@mtsales/integrations';
import {
  cs,
  emailDomain,
  FREEMAIL_DOMAINS,
  type CompanyDetail,
  type CompanyListItem,
  type ContactDto,
  type IcoLookupResult,
  type RelatedCompanyDto,
  type RelationType,
  type ServiceDto,
} from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { AuditService } from '../audit/audit.service';

type CompanyRow = typeof companies.$inferSelect;
type ContactRow = typeof contacts.$inferSelect;

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
const forbidden = () => new TRPCError({ code: 'FORBIDDEN', message: cs.errors.forbidden });
const registryDown = () => new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: cs.customers.registryDown });

/** Normalizace jména pro porovnání osob: malá písmena, bez diakritiky a mezer navíc. */
const normalizeName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export function toContactDto(c: ContactRow): ContactDto {
  return {
    id: c.id,
    firstName: c.firstName,
    lastName: c.lastName,
    position: c.position,
    email: c.email,
    phone: c.phone,
    note: c.note,
    isPrimary: c.isPrimary,
  };
}

export function toServiceDto(s: typeof services.$inferSelect): ServiceDto {
  return {
    id: s.id,
    type: s.type,
    phoneNumber: s.phoneNumber,
    iccid: s.iccid,
    tariff: s.tariff,
    userLabel: s.userLabel,
    monthlyPrice: s.monthlyPrice,
    operator: s.operator,
    operatorOther: s.operatorOther,
    commitmentEnd: s.commitmentEnd,
    note: s.note,
  };
}

export class CustomersService {
  /** Kdo chce vědět o předání zákazníka (obchody, úkoly) – předávají se „i s historií“. */
  readonly onTransfer: ((companyId: string, fromUserId: string, toUserId: string) => Promise<void>)[] = [];

  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  /** Otisk osoby (jméno + datum narození) – datum narození se neukládá. */
  personKey(firstName: string, lastName: string, birthDate: string | null): string {
    return createHmac('sha256', this.deps.config.APP_ENCRYPTION_KEY)
      .update(`${normalizeName(firstName)}|${normalizeName(lastName)}|${birthDate ?? ''}`)
      .digest('hex');
  }

  private async fetchRegistry(ico: string): Promise<RegistryCompany | null> {
    try {
      return await this.deps.registry.getByIco(ico);
    } catch (e) {
      if (e instanceof RegistryUnavailableError) throw registryDown();
      throw e;
    }
  }

  async getRow(id: string): Promise<CompanyRow> {
    const row = await this.db.query.companies.findFirst({ where: eq(companies.id, id) });
    if (!row) throw notFound();
    return row;
  }

  /** Firma, kterou smí uživatel upravovat (vlastník / manažer), jinak FORBIDDEN. */
  async assertCanEdit(user: AuthUser, companyId: string): Promise<CompanyRow> {
    const row = await this.getRow(companyId);
    if (!canEditCompany(user, row)) throw forbidden();
    return row;
  }

  private async ownerName(userId: string): Promise<string> {
    const u = await this.db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } });
    return u?.name ?? '—';
  }

  // ---------------------------------------------------------------- seznam

  async list(user: AuthUser, input: { query?: string; scope: 'mine' | 'all' }): Promise<CompanyListItem[]> {
    const today = toPragueDate(this.deps.now());
    const q = input.query?.trim();
    const like = q ? `%${q}%` : null;
    const rows = await this.db.execute<{
      id: string;
      name: string;
      ico: string | null;
      city: string | null;
      owner_id: string;
      owner_name: string;
      mobile_count: number;
      monthly_total: string | number;
      next_commitment_end: string | null;
    }>(sql`
      select c.id, c.name, c.ico, c.city, c.owner_id, u.name as owner_name,
        count(s.id) filter (where s.type in ('mobile', 'data'))::int as mobile_count,
        coalesce(sum(s.monthly_price), 0) as monthly_total,
        min(s.commitment_end) filter (where s.commitment_end >= ${today}::date)::text as next_commitment_end
      from ${companies} c
      join ${users} u on u.id = c.owner_id
      left join ${services} s on s.company_id = c.id
      where true
        ${input.scope === 'mine' ? sql`and c.owner_id = ${user.id}` : sql``}
        ${
          like
            ? sql`and (unaccent(lower(c.name)) like unaccent(lower(${like}))
                   or c.ico like ${like}
                   or unaccent(lower(coalesce(c.city, ''))) like unaccent(lower(${like})))`
            : sql``
        }
      group by c.id, u.name
      order by lower(c.name)
      limit 500
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      ico: r.ico,
      city: r.city,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      mobileCount: Number(r.mobile_count),
      monthlyTotal: Number(r.monthly_total),
      nextCommitmentEnd: r.next_commitment_end,
    }));
  }

  // ---------------------------------------------------------------- detail

  async get(user: AuthUser, id: string): Promise<CompanyDetail> {
    const c = await this.getRow(id);
    const [persons, shareholders, contactRows, serviceRows, owner, related] = await Promise.all([
      this.db
        .select()
        .from(companyPersons)
        .where(eq(companyPersons.companyId, id))
        .orderBy(asc(companyPersons.lastName)),
      this.db.select().from(companyShareholders).where(eq(companyShareholders.companyId, id)),
      this.db
        .select()
        .from(contacts)
        .where(eq(contacts.companyId, id))
        .orderBy(sql`${contacts.isPrimary} desc`, asc(contacts.lastName)),
      this.db.select().from(services).where(eq(services.companyId, id)).orderBy(asc(services.type), asc(services.phoneNumber)),
      this.ownerName(c.ownerId),
      this.related(c),
    ]);
    // GDPR / audit: kdo si zobrazil detail firmy.
    await this.audit.record({ actorUserId: user.id, action: 'company.view', entityType: 'company', entityId: id });
    return {
      id: c.id,
      ico: c.ico,
      dic: c.dic,
      name: c.name,
      legalForm: c.legalForm,
      addressText: c.addressText,
      city: c.city,
      region: c.region,
      primaryNace: c.primaryNace,
      primaryNaceName: naceName(c.primaryNace),
      employeeCategory: employeeCategoryName(c.employeeCategoryCode),
      foundedOn: c.foundedOn,
      dissolvedOn: c.dissolvedOn,
      inInsolvency: c.inInsolvency,
      website: c.website,
      phone: c.phone,
      email: c.email,
      internalNote: canSeeInternalNote(user, c) ? (c.internalNote ?? '') : null,
      ownerId: c.ownerId,
      ownerName: owner,
      canEdit: canEditCompany(user, c),
      aresSyncedAt: c.aresSyncedAt?.toISOString() ?? null,
      persons: persons.map((p) => ({ firstName: p.firstName, lastName: p.lastName, role: p.role, since: p.since })),
      shareholders: shareholders.map((s) => ({ ico: s.shareholderIco, name: s.shareholderName })),
      contacts: contactRows.map(toContactDto),
      services: serviceRows.map(toServiceDto),
      related,
    };
  }

  // ---------------------------------------------------------------- propojení (SPEC 5.1)

  async related(c: CompanyRow): Promise<RelatedCompanyDto[]> {
    type Row = { id: string; name: string; ico: string | null; owner_id: string; owner_name: string; detail: string };
    const out: RelatedCompanyDto[] = [];
    const seen = new Set<string>();
    const push = (rows: Row[], type: RelationType) => {
      for (const r of rows) {
        const key = `${r.id}|${type}`;
        if (r.id === c.id || seen.has(key)) continue;
        seen.add(key);
        out.push({ companyId: r.id, name: r.name, ico: r.ico, ownerId: r.owner_id, ownerName: r.owner_name, type, detail: r.detail });
      }
    };

    // 1) Stejná osoba (jednatel, společník…) – podle otisku jména a data narození.
    push(
      await this.db.execute<Row>(sql`
        select distinct c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name,
          p2.first_name || ' ' || p2.last_name || ' (' || p2.role || ')' as detail
        from ${companyPersons} p1
        join ${companyPersons} p2 on p2.person_key = p1.person_key and p2.company_id <> p1.company_id
        join ${companies} c2 on c2.id = p2.company_id
        join ${users} u on u.id = c2.owner_id
        where p1.company_id = ${c.id}`),
      'person',
    );

    // 2) Stejná adresa (adresní místo RÚIAN).
    if (c.addressPointCode) {
      push(
        await this.db.execute<Row>(sql`
          select c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name, coalesce(c2.address_text, '') as detail
          from ${companies} c2 join ${users} u on u.id = c2.owner_id
          where c2.address_point_code = ${c.addressPointCode} and c2.id <> ${c.id}`),
        'address',
      );
    }

    // 3) Skupina firem: mateřská, dceřiné a sesterské firmy podle firemních společníků.
    push(
      await this.db.execute<Row>(sql`
        select c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name, 'Společník této firmy' as detail
        from ${companyShareholders} sh
        join ${companies} c2 on c2.ico = sh.shareholder_ico
        join ${users} u on u.id = c2.owner_id
        where sh.company_id = ${c.id}
        union
        select c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name, 'Dceřiná firma' as detail
        from ${companyShareholders} sh
        join ${companies} c2 on c2.id = sh.company_id
        join ${users} u on u.id = c2.owner_id
        where ${c.ico ?? ''} <> '' and sh.shareholder_ico = ${c.ico ?? ''}
        union
        select c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name, 'Společný společník: ' || sh2.shareholder_name as detail
        from ${companyShareholders} sh1
        join ${companyShareholders} sh2 on sh2.shareholder_ico = sh1.shareholder_ico and sh2.company_id <> sh1.company_id
        join ${companies} c2 on c2.id = sh2.company_id
        join ${users} u on u.id = c2.owner_id
        where sh1.company_id = ${c.id} and sh1.shareholder_ico is not null`),
      'group',
    );

    // 4) Stejná e-mailová / webová doména (bez freemailů).
    const ownContacts = await this.db.select({ email: contacts.email }).from(contacts).where(eq(contacts.companyId, c.id));
    const domains = new Set<string>();
    for (const e of [c.email, ...ownContacts.map((x) => x.email)]) {
      const d = e ? emailDomain(e) : null;
      if (d && !FREEMAIL_DOMAINS.has(d)) domains.add(d);
    }
    if (c.website) {
      const host = c.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]?.toLowerCase();
      if (host && host.includes('.')) domains.add(host);
    }
    if (domains.size > 0) {
      const list = sql.join([...domains].map((d) => sql`${d}`), sql`, `);
      push(
        await this.db.execute<Row>(sql`
          select distinct c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name,
            coalesce(lower(split_part(ct.email, '@', 2)), lower(split_part(c2.email, '@', 2))) as detail
          from ${companies} c2
          join ${users} u on u.id = c2.owner_id
          left join ${contacts} ct on ct.company_id = c2.id
          where c2.id <> ${c.id} and (
            lower(split_part(ct.email, '@', 2)) in (${list})
            or lower(split_part(c2.email, '@', 2)) in (${list}))`),
        'emailDomain',
      );
    }

    // 5) Stejný obor (oddíl CZ-NACE) a kraj – nejvýš 5, jen jako tip.
    const division = naceDivision(c.primaryNace);
    if (division && c.region) {
      push(
        await this.db.execute<Row>(sql`
          select c2.id, c2.name, c2.ico, c2.owner_id, u.name as owner_name, coalesce(c2.city, '') as detail
          from ${companies} c2 join ${users} u on u.id = c2.owner_id
          where c2.id <> ${c.id} and c2.region = ${c.region} and left(c2.primary_nace, 2) = ${division}
          order by c2.name limit 5`),
        'industry',
      );
    }
    return out;
  }

  // ---------------------------------------------------------------- ARES

  async lookupIco(ico: string): Promise<IcoLookupResult> {
    const existingRow = await this.db.query.companies.findFirst({ where: eq(companies.ico, ico) });
    const existing = existingRow
      ? { id: existingRow.id, name: existingRow.name, ownerName: await this.ownerName(existingRow.ownerId) }
      : null;
    const r = await this.fetchRegistry(ico);
    return {
      existing,
      registry: r
        ? {
            ico: r.ico,
            name: r.name,
            legalForm: r.legalForm,
            address: r.address.text,
            employeeCategory: r.employeeCategory,
            primaryNaceName: naceName(r.primaryNace),
            persons: r.persons.map((p) => ({ firstName: p.firstName, lastName: p.lastName, role: p.role, since: p.since })),
            dissolvedOn: r.dissolvedOn,
          }
        : null,
    };
  }

  async searchRegistry(query: string) {
    let hits;
    try {
      hits = await this.deps.registry.search(query, 10);
    } catch (e) {
      if (e instanceof RegistryUnavailableError) throw registryDown();
      throw e;
    }
    const icos = hits.map((h) => h.ico);
    const existing = icos.length
      ? await this.db
          .select({ ico: companies.ico, id: companies.id, ownerName: users.name })
          .from(companies)
          .innerJoin(users, eq(users.id, companies.ownerId))
          .where(inArray(companies.ico, icos))
      : [];
    return hits.map((h) => {
      const e = existing.find((x) => x.ico === h.ico);
      return { ...h, existing: e ? { id: e.id, ownerName: e.ownerName } : null };
    });
  }

  private registryFields(r: RegistryCompany) {
    return {
      ico: r.ico,
      dic: r.dic,
      name: r.name,
      legalFormCode: r.legalFormCode,
      legalForm: r.legalForm,
      addressText: r.address.text || null,
      street: r.address.street,
      city: r.address.city,
      postalCode: r.address.postalCode,
      region: r.address.region,
      district: r.address.district,
      addressPointCode: r.address.addressPointCode,
      naceCodes: r.naceCodes,
      primaryNace: r.primaryNace,
      employeeCategoryCode: r.employeeCategoryCode,
      foundedOn: r.foundedOn,
      dissolvedOn: r.dissolvedOn,
      inInsolvency: r.inInsolvency,
      aresSyncedAt: this.deps.now(),
    };
  }

  private async replaceRegistryPeople(tx: Pick<AppDeps['db'], 'delete' | 'insert'>, companyId: string, r: RegistryCompany) {
    await tx.delete(companyPersons).where(eq(companyPersons.companyId, companyId));
    await tx.delete(companyShareholders).where(eq(companyShareholders.companyId, companyId));
    if (r.persons.length > 0) {
      await tx.insert(companyPersons).values(
        r.persons.map((p) => ({
          companyId,
          firstName: p.firstName,
          lastName: p.lastName,
          role: p.role,
          since: p.since,
          personKey: this.personKey(p.firstName, p.lastName, p.birthDate),
        })),
      );
    }
    if (r.corporateShareholders.length > 0) {
      await tx
        .insert(companyShareholders)
        .values(r.corporateShareholders.map((s) => ({ companyId, shareholderIco: s.ico, shareholderName: s.name })));
    }
  }

  // ---------------------------------------------------------------- změny

  private async assertAssignableOwner(user: AuthUser, ownerId: string) {
    if (ownerId !== user.id && !user.permissions.has('customers.manageAll')) throw forbidden();
    const owner = await this.db.query.users.findFirst({ where: eq(users.id, ownerId) });
    const roles = await this.db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, ownerId));
    if (!owner?.isActive || !roles.some((r) => r.role === 'sales' || r.role === 'manager')) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Firmu lze přidělit jen aktivnímu obchodníkovi nebo manažerovi.' });
    }
  }

  async create(user: AuthUser, input: { ico: string; ownerId?: string } | { name: string; ownerId?: string }) {
    if (!user.permissions.has('customers.create')) throw forbidden();
    const ownerId = input.ownerId ?? user.id;
    await this.assertAssignableOwner(user, ownerId);

    if ('ico' in input) {
      const existing = await this.db.query.companies.findFirst({ where: eq(companies.ico, input.ico) });
      if (existing) throw new TRPCError({ code: 'CONFLICT', message: cs.customers.exists(await this.ownerName(existing.ownerId)) });
      const r = await this.fetchRegistry(input.ico);
      if (!r) throw new TRPCError({ code: 'NOT_FOUND', message: cs.customers.notFound });
      const id = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(companies)
          .values({ ...this.registryFields(r), ownerId, createdById: user.id })
          .returning({ id: companies.id });
        await this.replaceRegistryPeople(tx, row!.id, r);
        return row!.id;
      });
      await this.audit.record({ actorUserId: user.id, action: 'company.create', entityType: 'company', entityId: id, metadata: { source: 'ares' } });
      return { id };
    }

    const [row] = await this.db
      .insert(companies)
      .values({ name: input.name, ownerId, createdById: user.id })
      .returning({ id: companies.id });
    await this.audit.record({ actorUserId: user.id, action: 'company.create', entityType: 'company', entityId: row!.id, metadata: { source: 'manual' } });
    return { id: row!.id };
  }

  async refreshFromRegistry(user: AuthUser, id: string) {
    const c = await this.assertCanEdit(user, id);
    if (!c.ico) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Firma nemá IČO.' });
    const r = await this.fetchRegistry(c.ico);
    if (!r) throw new TRPCError({ code: 'NOT_FOUND', message: cs.customers.notFound });
    await this.db.transaction(async (tx) => {
      await tx.update(companies).set(this.registryFields(r)).where(eq(companies.id, id));
      await this.replaceRegistryPeople(tx, id, r);
    });
    await this.audit.record({ actorUserId: user.id, action: 'company.refresh', entityType: 'company', entityId: id });
    return { ok: true as const };
  }

  async update(
    user: AuthUser,
    input: {
      id: string;
      name?: string;
      website?: string | null;
      phone?: string | null;
      email?: string | null;
      internalNote?: string | null;
    },
  ) {
    const c = await this.assertCanEdit(user, input.id);
    const patch: Partial<typeof companies.$inferInsert> = {};
    // Název firmy s IČO se bere z ARES; ručně jen u firem bez IČO.
    if (input.name !== undefined && !c.ico) patch.name = input.name;
    if (input.website !== undefined) patch.website = input.website;
    if (input.phone !== undefined) patch.phone = input.phone;
    if (input.email !== undefined) patch.email = input.email;
    if (input.internalNote !== undefined) patch.internalNote = input.internalNote;
    if (Object.keys(patch).length > 0) await this.db.update(companies).set(patch).where(eq(companies.id, c.id));
    await this.audit.record({
      actorUserId: user.id,
      action: 'company.update',
      entityType: 'company',
      entityId: c.id,
      metadata: { fields: Object.keys(patch) },
    });
    return { ok: true as const };
  }

  /** Předání zákazníka i s historií – historie je navázaná na firmu, ne na obchodníka. */
  async transfer(user: AuthUser, input: { id: string; ownerId: string }) {
    const c = await this.assertCanEdit(user, input.id);
    if (c.ownerId === input.ownerId) return { ok: true as const };
    if (!user.permissions.has('customers.manageAll') && c.ownerId !== user.id) throw forbidden();
    const owner = await this.db.query.users.findFirst({ where: eq(users.id, input.ownerId) });
    const roles = await this.db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, input.ownerId));
    if (!owner?.isActive || !roles.some((r) => r.role === 'sales' || r.role === 'manager')) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Firmu lze předat jen aktivnímu obchodníkovi nebo manažerovi.' });
    }
    await this.db.update(companies).set({ ownerId: input.ownerId }).where(eq(companies.id, c.id));
    for (const handler of this.onTransfer) await handler(c.id, c.ownerId, input.ownerId);
    await this.audit.record({
      actorUserId: user.id,
      action: 'company.transfer',
      entityType: 'company',
      entityId: c.id,
      metadata: { from: c.ownerId, to: input.ownerId },
    });
    return { ok: true as const };
  }

  async remove(user: AuthUser, id: string) {
    if (!user.permissions.has('customers.manageAll')) throw forbidden();
    await this.getRow(id);
    await this.db.delete(companies).where(eq(companies.id, id));
    await this.audit.record({ actorUserId: user.id, action: 'company.delete', entityType: 'company', entityId: id });
    return { ok: true as const };
  }

  // ---------------------------------------------------------------- kontakty

  async createContact(
    user: AuthUser,
    input: { companyId: string } & Omit<Partial<ContactDto>, 'id'> & { lastName: string },
  ): Promise<ContactDto> {
    await this.assertCanEdit(user, input.companyId);
    const [row] = await this.db.transaction(async (tx) => {
      if (input.isPrimary) await tx.update(contacts).set({ isPrimary: false }).where(eq(contacts.companyId, input.companyId));
      return tx
        .insert(contacts)
        .values({
          companyId: input.companyId,
          firstName: input.firstName ?? null,
          lastName: input.lastName,
          position: input.position ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          note: input.note ?? null,
          isPrimary: input.isPrimary ?? false,
          createdById: user.id,
        })
        .returning();
    });
    await this.audit.record({ actorUserId: user.id, action: 'contact.create', entityType: 'contact', entityId: row!.id, metadata: { companyId: input.companyId } });
    return toContactDto(row!);
  }

  async updateContact(user: AuthUser, input: { id: string } & Omit<Partial<ContactDto>, 'id'>): Promise<ContactDto> {
    const existing = await this.db.query.contacts.findFirst({ where: eq(contacts.id, input.id) });
    if (!existing) throw notFound();
    await this.assertCanEdit(user, existing.companyId);
    const patch: Partial<typeof contacts.$inferInsert> = {};
    for (const key of ['firstName', 'lastName', 'position', 'email', 'phone', 'note', 'isPrimary'] as const) {
      if (input[key] !== undefined) (patch as Record<string, unknown>)[key] = input[key];
    }
    const [row] = await this.db.transaction(async (tx) => {
      if (input.isPrimary) await tx.update(contacts).set({ isPrimary: false }).where(eq(contacts.companyId, existing.companyId));
      return tx.update(contacts).set(patch).where(eq(contacts.id, input.id)).returning();
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'contact.update',
      entityType: 'contact',
      entityId: input.id,
      metadata: { fields: Object.keys(patch) },
    });
    return toContactDto(row!);
  }

  async deleteContact(user: AuthUser, id: string) {
    const existing = await this.db.query.contacts.findFirst({ where: eq(contacts.id, id) });
    if (!existing) throw notFound();
    await this.assertCanEdit(user, existing.companyId);
    await this.db.delete(contacts).where(and(eq(contacts.id, id)));
    await this.audit.record({ actorUserId: user.id, action: 'contact.delete', entityType: 'contact', entityId: id });
    return { ok: true as const };
  }
}
