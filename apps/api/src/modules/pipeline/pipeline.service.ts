import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { companies, dealItems, deals, dealStageHistory, lostReasons, pipelineStages, users } from '@mtsales/db';
import {
  canEditCompany,
  canMoveDeal,
  dealMonthlyValue,
  isBlockedFromNewDeals,
  isOverdue,
  MOVE_REJECTION_MESSAGES,
} from '@mtsales/domain';
import {
  cs,
  type DealCard,
  type DealDetail,
  type LostReasonDto,
  type NextStepDto,
  type NextStepInput,
  type StageDto,
} from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { ActivitiesService } from '../activities/activities.service';
import type { AuditService } from '../audit/audit.service';
import type { CustomersService } from '../customers/customers.service';
import type { TasksService } from '../tasks/tasks.service';

type DealRow = typeof deals.$inferSelect;
type ItemInput = { category: DealItemCategory; name?: string | null; quantity: number; unitPrice: number };
type DealItemCategory = (typeof dealItems.$inferInsert)['category'];

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
const forbidden = () => new TRPCError({ code: 'FORBIDDEN', message: cs.errors.forbidden });

/** Obchod vidí a mění jen jeho vlastník a manažeři (SPEC 5.1). */
const canSeeDeal = (user: AuthUser, deal: { ownerId: string }) =>
  deal.ownerId === user.id || user.permissions.has('customers.manageAll');

export class PipelineService {
  /** Kolik úkolů po termínu má uživatel + práh „Nejdřív dořeš“ – dodává modul disciplína. */
  blockCheck: (userId: string) => Promise<{ overdue: number; threshold: number }> = async () => ({ overdue: 0, threshold: 999 });

  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly customers: CustomersService,
    private readonly tasks: TasksService,
    private readonly activities: ActivitiesService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  // ---------------------------------------------------------------- fáze a důvody prohry

  async stages(includeInactive = false): Promise<StageDto[]> {
    const rows = await this.db
      .select()
      .from(pipelineStages)
      .where(includeInactive ? undefined : eq(pipelineStages.isActive, true))
      .orderBy(asc(pipelineStages.sortOrder));
    return rows.map((s) => ({ id: s.id, name: s.name, sortOrder: s.sortOrder, kind: s.kind, isActive: s.isActive }));
  }

  async lostReasons(includeInactive = false): Promise<LostReasonDto[]> {
    const rows = await this.db
      .select()
      .from(lostReasons)
      .where(includeInactive ? undefined : eq(lostReasons.isActive, true))
      .orderBy(asc(lostReasons.sortOrder));
    return rows.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sortOrder, isActive: r.isActive }));
  }

  /** Manažer: přejmenování, pořadí, nové fáze, skrytí. Vyhráno/Prohráno zůstávají vždy aktivní a na konci. */
  async saveStages(user: AuthUser, input: { stages: { id?: string; name: string; sortOrder: number; isActive: boolean }[] }) {
    if (!user.permissions.has('settings.manage')) throw forbidden();
    const existing = await this.db.select().from(pipelineStages);
    await this.db.transaction(async (tx) => {
      for (const s of input.stages) {
        const current = s.id ? existing.find((e) => e.id === s.id) : undefined;
        if (s.id && !current) throw notFound();
        if (current && current.kind !== 'open') {
          await tx.update(pipelineStages).set({ name: s.name }).where(eq(pipelineStages.id, current.id));
          continue;
        }
        if (current) {
          if (!s.isActive && current.isActive) {
            const [n] = await tx
              .select({ n: sql<number>`count(*)::int` })
              .from(deals)
              .where(and(eq(deals.stageId, current.id), sql`${deals.closedAt} is null`));
            if ((n?.n ?? 0) > 0) {
              throw new TRPCError({ code: 'BAD_REQUEST', message: `Fázi „${current.name}“ nejde skrýt – jsou v ní otevřené obchody.` });
            }
          }
          await tx
            .update(pipelineStages)
            .set({ name: s.name, sortOrder: Math.min(s.sortOrder, 89), isActive: s.isActive })
            .where(eq(pipelineStages.id, current.id));
        } else {
          await tx.insert(pipelineStages).values({ name: s.name, sortOrder: Math.min(s.sortOrder, 89), kind: 'open', isActive: s.isActive });
        }
      }
    });
    await this.audit.record({ actorUserId: user.id, action: 'settings.stages', entityType: 'settings' });
    return this.stages(true);
  }

  async saveLostReasons(user: AuthUser, input: { reasons: { id?: string; name: string; sortOrder: number; isActive: boolean }[] }) {
    if (!user.permissions.has('settings.manage')) throw forbidden();
    await this.db.transaction(async (tx) => {
      for (const r of input.reasons) {
        if (r.id) await tx.update(lostReasons).set({ name: r.name, sortOrder: r.sortOrder, isActive: r.isActive }).where(eq(lostReasons.id, r.id));
        else await tx.insert(lostReasons).values({ name: r.name, sortOrder: r.sortOrder, isActive: r.isActive });
      }
    });
    await this.audit.record({ actorUserId: user.id, action: 'settings.lost_reasons', entityType: 'settings' });
    return this.lostReasons(true);
  }

  // ---------------------------------------------------------------- obchody – čtení

  async getRow(id: string): Promise<DealRow> {
    const row = await this.db.query.deals.findFirst({ where: eq(deals.id, id) });
    if (!row) throw notFound();
    return row;
  }

  /** Pro modul aktivit: obchod (id, firma, vlastník) nebo null. */
  lookup = async (id: string) => {
    const row = await this.db.query.deals.findFirst({ where: eq(deals.id, id), columns: { id: true, companyId: true, ownerId: true } });
    return row ?? null;
  };

  private async cards(where: ReturnType<typeof and> | undefined): Promise<DealCard[]> {
    const rows = await this.db
      .select({
        deal: deals,
        companyName: companies.name,
        ownerName: users.name,
        stageKind: pipelineStages.kind,
        monthlyValue: sql<number>`coalesce((select sum(${dealItems.quantity} * ${dealItems.unitPrice}) from ${dealItems} where ${dealItems.dealId} = ${deals.id}), 0)`,
      })
      .from(deals)
      .innerJoin(companies, eq(companies.id, deals.companyId))
      .innerJoin(users, eq(users.id, deals.ownerId))
      .innerJoin(pipelineStages, eq(pipelineStages.id, deals.stageId))
      .where(where)
      .orderBy(asc(deals.createdAt));
    const next = await this.tasks.nextSteps(rows.map((r) => r.deal.id));
    const now = this.deps.now();
    return rows.map((r) => {
      const t = next.get(r.deal.id);
      const nextStep: NextStepDto | null = t
        ? { taskId: t.id, title: t.title, dueDate: t.dueDate, dueTime: t.dueTime, overdue: isOverdue(t.dueDate, now) }
        : null;
      return {
        id: r.deal.id,
        title: r.deal.title,
        companyId: r.deal.companyId,
        companyName: r.companyName,
        ownerId: r.deal.ownerId,
        ownerName: r.ownerName,
        stageId: r.deal.stageId,
        stageKind: r.stageKind,
        monthlyValue: Number(r.monthlyValue),
        expectedCloseDate: r.deal.expectedCloseDate,
        nextStep,
        closedAt: r.deal.closedAt?.toISOString() ?? null,
      };
    });
  }

  /** Obchodník vidí své obchody, manažer i všechny („all“). Uzavřené jen za posledních 90 dní. */
  async list(user: AuthUser, input: { scope: 'mine' | 'all'; companyId?: string }): Promise<DealCard[]> {
    const all = input.scope === 'all' && user.permissions.has('customers.manageAll');
    return this.cards(
      and(
        all ? undefined : eq(deals.ownerId, user.id),
        input.companyId ? eq(deals.companyId, input.companyId) : undefined,
        sql`(${deals.closedAt} is null or ${deals.closedAt} > now() - interval '90 days')`,
      ),
    );
  }

  /** Otevřené obchody uživatele a kolik z nich má další krok včas – pro skóre disciplíny. */
  async nextStepStats(userId: string): Promise<{ openDeals: number; timely: number }> {
    const open = await this.cards(and(eq(deals.ownerId, userId), sql`${deals.closedAt} is null`));
    return { openDeals: open.length, timely: open.filter((d) => d.nextStep && !d.nextStep.overdue).length };
  }

  async get(user: AuthUser, id: string): Promise<DealDetail> {
    const deal = await this.getRow(id);
    if (!canSeeDeal(user, deal)) throw forbidden();
    const [card] = await this.cards(eq(deals.id, id));
    const [items, history, reason, taskList, hasActivity] = await Promise.all([
      this.db.select().from(dealItems).where(eq(dealItems.dealId, id)).orderBy(asc(dealItems.category)),
      this.db
        .select({
          from: sql<string | null>`(select name from ${pipelineStages} s where s.id = ${dealStageHistory.fromStageId})`,
          to: pipelineStages.name,
          by: users.name,
          at: dealStageHistory.changedAt,
        })
        .from(dealStageHistory)
        .innerJoin(pipelineStages, eq(pipelineStages.id, dealStageHistory.toStageId))
        .leftJoin(users, eq(users.id, dealStageHistory.changedById))
        .where(eq(dealStageHistory.dealId, id))
        .orderBy(asc(dealStageHistory.changedAt)),
      deal.lostReasonId ? this.db.query.lostReasons.findFirst({ where: eq(lostReasons.id, deal.lostReasonId) }) : null,
      this.tasks.forDeal(id),
      this.activities.hasActivitySince(deal.companyId, deal.stageChangedAt),
    ]);
    return {
      ...card!,
      items: items.map((i) => ({ id: i.id, category: i.category, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
      lostReason: reason?.name ?? null,
      lostNote: deal.lostNote,
      stageChangedAt: deal.stageChangedAt.toISOString(),
      hasActivitySinceStageChange: hasActivity,
      history: history.map((h) => ({ fromStage: h.from, toStage: h.to, changedBy: h.by, changedAt: h.at.toISOString() })),
      tasks: taskList,
    };
  }

  // ---------------------------------------------------------------- obchody – změny

  async create(
    user: AuthUser,
    input: { companyId: string; title: string; expectedCloseDate?: string | null; items?: ItemInput[]; nextStep: NextStepInput },
  ) {
    const company = await this.customers.assertCanEdit(user, input.companyId);
    const { overdue, threshold } = await this.blockCheck(user.id);
    if (isBlockedFromNewDeals(overdue, threshold)) {
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: cs.deals.blocked(overdue) });
    }
    const [first] = await this.db
      .select()
      .from(pipelineStages)
      .where(and(eq(pipelineStages.kind, 'open'), eq(pipelineStages.isActive, true)))
      .orderBy(asc(pipelineStages.sortOrder))
      .limit(1);
    if (!first) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Pipeline nemá žádnou aktivní fázi.' });
    const now = this.deps.now();
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(deals)
        .values({
          companyId: company.id,
          ownerId: company.ownerId,
          title: input.title,
          stageId: first.id,
          stageChangedAt: now,
          expectedCloseDate: input.expectedCloseDate ?? null,
          createdById: user.id,
        })
        .returning({ id: deals.id });
      await tx.insert(dealStageHistory).values({ dealId: row!.id, toStageId: first.id, changedById: user.id, changedAt: now });
      if (input.items?.length) await tx.insert(dealItems).values(input.items.map((i) => ({ ...i, name: i.name ?? null, dealId: row!.id })));
      return row!.id;
    });
    await this.tasks.createNextStep(user, { id, companyId: company.id, ownerId: company.ownerId }, input.nextStep);
    await this.audit.record({ actorUserId: user.id, action: 'deal.create', entityType: 'deal', entityId: id, metadata: { companyId: company.id } });
    return { id };
  }

  private async assertCanChange(user: AuthUser, id: string) {
    const deal = await this.getRow(id);
    if (!canSeeDeal(user, deal)) throw forbidden();
    return deal;
  }

  async update(user: AuthUser, input: { id: string; title?: string; expectedCloseDate?: string | null }) {
    const deal = await this.assertCanChange(user, input.id);
    const patch: Partial<typeof deals.$inferInsert> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.expectedCloseDate !== undefined) patch.expectedCloseDate = input.expectedCloseDate;
    if (Object.keys(patch).length) await this.db.update(deals).set(patch).where(eq(deals.id, deal.id));
    await this.audit.record({ actorUserId: user.id, action: 'deal.update', entityType: 'deal', entityId: deal.id, metadata: { fields: Object.keys(patch) } });
    return { ok: true as const };
  }

  async setItems(user: AuthUser, input: { id: string; items: ItemInput[] }) {
    const deal = await this.assertCanChange(user, input.id);
    if (deal.closedAt) throw new TRPCError({ code: 'BAD_REQUEST', message: MOVE_REJECTION_MESSAGES.closed });
    await this.db.transaction(async (tx) => {
      await tx.delete(dealItems).where(eq(dealItems.dealId, deal.id));
      if (input.items.length) await tx.insert(dealItems).values(input.items.map((i) => ({ ...i, name: i.name ?? null, dealId: deal.id })));
    });
    await this.audit.record({ actorUserId: user.id, action: 'deal.items', entityType: 'deal', entityId: deal.id });
    return { ok: true as const };
  }

  /** Posun fáze dle pravidel SPEC 6.3 / 6.4.1 (kontrola v doméně). */
  async move(user: AuthUser, input: { id: string; stageId: string; lostReasonId?: string | null; lostNote?: string | null }) {
    const deal = await this.assertCanChange(user, input.id);
    const stages = await this.db.select().from(pipelineStages).where(inArray(pipelineStages.id, [deal.stageId, input.stageId]));
    const from = stages.find((s) => s.id === deal.stageId)!;
    const to = stages.find((s) => s.id === input.stageId);
    if (!to || !to.isActive) throw notFound();
    if (input.lostReasonId) {
      const reason = await this.db.query.lostReasons.findFirst({ where: and(eq(lostReasons.id, input.lostReasonId), eq(lostReasons.isActive, true)) });
      if (!reason) throw notFound();
    }
    const items = await this.db.select().from(dealItems).where(eq(dealItems.dealId, deal.id));
    const verdict = canMoveDeal({
      from,
      to,
      hasActivitySinceStageChange: await this.activities.hasActivitySince(deal.companyId, deal.stageChangedAt),
      lostReasonId: input.lostReasonId,
      monthlyValue: dealMonthlyValue(items),
    });
    if (!verdict.ok) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: MOVE_REJECTION_MESSAGES[verdict.reason] });

    const now = this.deps.now();
    const closing = to.kind !== 'open';
    await this.db.transaction(async (tx) => {
      await tx
        .update(deals)
        .set({
          stageId: to.id,
          stageChangedAt: now,
          closedAt: closing ? now : null,
          lostReasonId: to.kind === 'lost' ? input.lostReasonId : null,
          lostNote: to.kind === 'lost' ? (input.lostNote ?? null) : null,
        })
        .where(eq(deals.id, deal.id));
      await tx.insert(dealStageHistory).values({ dealId: deal.id, fromStageId: from.id, toStageId: to.id, changedById: user.id, changedAt: now });
    });
    if (closing) await this.tasks.cancelOpenForDeal(deal.id);
    await this.audit.record({
      actorUserId: user.id,
      action: 'deal.move',
      entityType: 'deal',
      entityId: deal.id,
      metadata: { from: from.id, to: to.id, kind: to.kind },
    });
    return { ok: true as const };
  }

  /** Předání zákazníka: otevřené obchody přejdou na nového vlastníka. */
  async transferCompany(companyId: string, toUserId: string) {
    await this.db
      .update(deals)
      .set({ ownerId: toUserId })
      .where(and(eq(deals.companyId, companyId), sql`${deals.closedAt} is null`, ne(deals.ownerId, toUserId)));
  }

  /** Smí uživatel u firmy zakládat obchody? (pro UI) */
  canCreateFor(user: AuthUser, company: { ownerId: string }) {
    return canEditCompany(user, company);
  }

  /** Rozpracovanost obchodů pro ranní a večerní přehled (SPEC 6.4.2). */
  async digestPipeline(userId: string, day: string, staleDays = 14) {
    const [open, stages] = await Promise.all([
      this.cards(and(eq(deals.ownerId, userId), sql`${deals.closedAt} is null`)),
      this.stages(),
    ]);
    const byStage = stages
      .filter((s) => s.kind === 'open')
      .map((s) => {
        const list = open.filter((d) => d.stageId === s.id);
        return { name: s.name, count: list.length, value: list.reduce((a, d) => a + d.monthlyValue, 0) };
      })
      .filter((s) => s.count > 0);
    const last = await this.activities.lastActivityByCompany([...new Set(open.map((d) => d.companyId))]);
    const created = new Map(
      (open.length ? await this.db.select({ id: deals.id, createdAt: deals.createdAt }).from(deals).where(inArray(deals.id, open.map((d) => d.id))) : []).map(
        (r) => [r.id, r.createdAt],
      ),
    );
    const now = this.deps.now().getTime();
    const stale = open
      .map((d) => {
        const since = last.get(d.companyId) ?? created.get(d.id) ?? new Date(now);
        return { title: d.title, companyName: d.companyName, days: Math.floor((now - since.getTime()) / 86_400_000), url: `/obchody/${d.id}` };
      })
      .filter((d) => d.days > staleDays)
      .sort((a, b) => b.days - a.days)
      .slice(0, 10);

    const onDay = (col: unknown) => sql`(${col} at time zone 'Europe/Prague')::date = ${day}::date`;
    const [moved] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(dealStageHistory)
      .innerJoin(deals, eq(deals.id, dealStageHistory.dealId))
      .where(and(eq(deals.ownerId, userId), sql`${dealStageHistory.fromStageId} is not null`, onDay(dealStageHistory.changedAt)));
    const closed = await this.cards(and(eq(deals.ownerId, userId), sql`${deals.closedAt} is not null`, onDay(deals.closedAt)));
    const reasons = closed.some((d) => d.stageKind === 'lost')
      ? await this.db
          .select({ id: deals.id, reason: lostReasons.name })
          .from(deals)
          .leftJoin(lostReasons, eq(lostReasons.id, deals.lostReasonId))
          .where(inArray(deals.id, closed.map((d) => d.id)))
      : [];
    return {
      stages: byStage,
      stale,
      staleDays,
      moved: moved?.n ?? 0,
      won: closed.filter((d) => d.stageKind === 'won').map((d) => ({ title: d.title, value: d.monthlyValue })),
      lost: closed.filter((d) => d.stageKind === 'lost').map((d) => ({ title: d.title, reason: reasons.find((r) => r.id === d.id)?.reason ?? null })),
    };
  }
}
