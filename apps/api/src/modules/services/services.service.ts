import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { services } from '@mtsales/db';
import { cs, type ServiceDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { AuditService } from '../audit/audit.service';
import { toServiceDto, type CustomersService } from '../customers/customers.service';

type ServiceInput = Omit<ServiceDto, 'id' | 'type' | 'operator'> & {
  type: ServiceDto['type'];
  operator: ServiceDto['operator'];
};

const FIELDS = [
  'type',
  'phoneNumber',
  'iccid',
  'tariff',
  'userLabel',
  'monthlyPrice',
  'operator',
  'operatorOther',
  'commitmentEnd',
  'note',
] as const;

/** Evidence služeb zákazníka (SPEC 6.2). Upravovat smí vlastník firmy nebo manažer. */
export class ServicesService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly customers: CustomersService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  private pick(input: Partial<ServiceInput>) {
    const out: Partial<typeof services.$inferInsert> = {};
    for (const key of FIELDS) {
      const value = input[key];
      if (value !== undefined) (out as Record<string, unknown>)[key] = value;
    }
    return out;
  }

  async create(user: AuthUser, input: { companyId: string } & Partial<ServiceInput> & Pick<ServiceInput, 'type' | 'operator'>) {
    await this.customers.assertCanEdit(user, input.companyId);
    const [row] = await this.db
      .insert(services)
      .values({ ...this.pick(input), type: input.type, operator: input.operator, companyId: input.companyId, createdById: user.id })
      .returning();
    await this.audit.record({
      actorUserId: user.id,
      action: 'service.create',
      entityType: 'service',
      entityId: row!.id,
      metadata: { companyId: input.companyId, type: input.type },
    });
    return toServiceDto(row!);
  }

  async update(user: AuthUser, input: { id: string } & Partial<ServiceInput>) {
    const existing = await this.db.query.services.findFirst({ where: eq(services.id, input.id) });
    if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
    await this.customers.assertCanEdit(user, existing.companyId);
    const patch = this.pick(input);
    const [row] = await this.db.update(services).set(patch).where(eq(services.id, input.id)).returning();
    await this.audit.record({
      actorUserId: user.id,
      action: 'service.update',
      entityType: 'service',
      entityId: input.id,
      metadata: { fields: Object.keys(patch) },
    });
    return toServiceDto(row!);
  }

  async remove(user: AuthUser, id: string) {
    const existing = await this.db.query.services.findFirst({ where: eq(services.id, id) });
    if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
    await this.customers.assertCanEdit(user, existing.companyId);
    await this.db.delete(services).where(eq(services.id, id));
    await this.audit.record({ actorUserId: user.id, action: 'service.delete', entityType: 'service', entityId: id });
    return { ok: true as const };
  }
}
