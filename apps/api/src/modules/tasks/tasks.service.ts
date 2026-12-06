import { TRPCError } from '@trpc/server';
import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import { companies, deals, pipelineStages, tasks, users } from '@mtsales/db';
import { addDays, isOverdue, toPragueDate } from '@mtsales/domain';
import { cs, NEXT_STEP_REQUIRED, type NextStepInput, type TaskDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { AuditService } from '../audit/audit.service';

type TaskRow = typeof tasks.$inferSelect;

const notFound = () => new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
const forbidden = () => new TRPCError({ code: 'FORBIDDEN', message: cs.errors.forbidden });

/**
 * Úkoly a „další kroky“ obchodů. Invariant: otevřený obchod má vždy alespoň jeden otevřený úkol (SPEC 6.4.1 bod 3).
 * Pozn.: kvůli zobrazení jmen se čtou (jen čtou) i tabulky uživatelů, firem a obchodů (ADR A13).
 */
export class TasksService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  private today() {
    return toPragueDate(this.deps.now());
  }

  /** Úkoly jako DTO se jmény (řazeno podle termínu). */
  async query(where: ReturnType<typeof and> | undefined, limit = 500): Promise<TaskDto[]> {
    const rows = await this.db
      .select({
        task: tasks,
        assigneeName: users.name,
        companyName: companies.name,
        dealTitle: deals.title,
      })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assigneeId))
      .leftJoin(companies, eq(companies.id, tasks.companyId))
      .leftJoin(deals, eq(deals.id, tasks.dealId))
      .where(where)
      .orderBy(asc(tasks.dueDate), sql`${tasks.dueTime} nulls last`, asc(tasks.createdAt))
      .limit(limit);
    const now = this.deps.now();
    return rows.map(({ task, assigneeName, companyName, dealTitle }) => ({
      id: task.id,
      title: task.title,
      note: task.note,
      dueDate: task.dueDate,
      dueTime: task.dueTime,
      status: task.status,
      overdue: task.status === 'open' && isOverdue(task.dueDate, now),
      assigneeId: task.assigneeId,
      assigneeName,
      companyId: task.companyId,
      companyName,
      dealId: task.dealId,
      dealTitle,
      completedAt: task.completedAt?.toISOString() ?? null,
    }));
  }

  /** Můj den: po termínu, dnes, příštích 7 dní. */
  async myTasks(userId: string) {
    const today = this.today();
    const open = and(eq(tasks.assigneeId, userId), eq(tasks.status, 'open'));
    const [overdue, todayList, upcoming] = await Promise.all([
      this.query(and(open, lt(tasks.dueDate, today))),
      this.query(and(open, eq(tasks.dueDate, today))),
      this.query(and(open, sql`${tasks.dueDate} > ${today}`, lte(tasks.dueDate, addDays(today, 7)))),
    ]);
    return { overdue, today: todayList, upcoming };
  }

  async countOverdue(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(eq(tasks.assigneeId, userId), eq(tasks.status, 'open'), lt(tasks.dueDate, this.today())));
    return row?.n ?? 0;
  }

  forCompany(companyId: string) {
    return this.query(eq(tasks.companyId, companyId), 200);
  }

  forDeal(dealId: string) {
    return this.query(eq(tasks.dealId, dealId), 200);
  }

  /** Nejbližší otevřený úkol (= další krok) pro každý obchod. */
  async nextSteps(dealIds: string[]): Promise<Map<string, TaskRow>> {
    const map = new Map<string, TaskRow>();
    if (dealIds.length === 0) return map;
    const rows = await this.db
      .select()
      .from(tasks)
      .where(and(inArray(tasks.dealId, dealIds), eq(tasks.status, 'open')))
      .orderBy(asc(tasks.dueDate), sql`${tasks.dueTime} nulls last`);
    for (const r of rows) if (r.dealId && !map.has(r.dealId)) map.set(r.dealId, r);
    return map;
  }

  private async getRow(id: string) {
    const row = await this.db.query.tasks.findFirst({ where: eq(tasks.id, id) });
    if (!row) throw notFound();
    return row;
  }

  /** Úkol smí měnit řešitel, autor nebo manažer. */
  private assertCanChange(user: AuthUser, task: TaskRow) {
    if (task.assigneeId !== user.id && task.createdById !== user.id && !user.permissions.has('customers.manageAll')) {
      throw forbidden();
    }
  }

  async create(
    user: AuthUser,
    input: {
      title: string;
      dueDate: string;
      dueTime?: string | null;
      note?: string | null;
      companyId?: string | null;
      dealId?: string | null;
      assigneeId?: string;
      kind?: 'manual' | 'system' | 'retention' | 'backoffice';
    },
  ): Promise<string> {
    const assigneeId = input.assigneeId ?? user.id;
    if (assigneeId !== user.id && !user.permissions.has('customers.manageAll')) throw forbidden();
    const [row] = await this.db
      .insert(tasks)
      .values({
        title: input.title,
        dueDate: input.dueDate,
        dueTime: input.dueTime ?? null,
        note: input.note ?? null,
        companyId: input.companyId ?? null,
        dealId: input.dealId ?? null,
        assigneeId,
        kind: input.kind ?? 'manual',
        createdById: user.id,
      })
      .returning({ id: tasks.id });
    await this.audit.record({ actorUserId: user.id, action: 'task.create', entityType: 'task', entityId: row!.id });
    return row!.id;
  }

  /** Další krok obchodu – úkol pro vlastníka obchodu. */
  createNextStep(user: AuthUser, deal: { id: string; companyId: string; ownerId: string }, step: NextStepInput) {
    return this.create(user, {
      title: step.title,
      dueDate: step.dueDate,
      dueTime: step.dueTime ?? null,
      companyId: deal.companyId,
      dealId: deal.id,
      assigneeId: deal.ownerId === user.id || user.permissions.has('customers.manageAll') ? deal.ownerId : user.id,
    });
  }

  async update(user: AuthUser, input: { id: string; title?: string; dueDate?: string; dueTime?: string | null; note?: string | null }) {
    const task = await this.getRow(input.id);
    this.assertCanChange(user, task);
    const patch: Partial<typeof tasks.$inferInsert> = {};
    for (const k of ['title', 'dueDate', 'dueTime', 'note'] as const) {
      if (input[k] !== undefined) (patch as Record<string, unknown>)[k] = input[k];
    }
    if (Object.keys(patch).length) await this.db.update(tasks).set(patch).where(eq(tasks.id, task.id));
    await this.audit.record({ actorUserId: user.id, action: 'task.update', entityType: 'task', entityId: task.id, metadata: { fields: Object.keys(patch) } });
    return { ok: true as const };
  }

  /**
   * Splnění / zrušení úkolu. Pokud jde o poslední otevřený krok otevřeného obchodu, je nutné zadat další krok
   * (jinak chyba NEXT_STEP_REQUIRED) – obchod nesmí zůstat bez dalšího kroku.
   */
  async close(user: AuthUser, input: { id: string; nextStep?: NextStepInput }, status: 'done' | 'cancelled') {
    const task = await this.getRow(input.id);
    this.assertCanChange(user, task);
    if (task.status !== 'open') return { ok: true as const };

    let deal: { id: string; companyId: string; ownerId: string } | null = null;
    if (task.dealId) {
      const [d] = await this.db
        .select({ id: deals.id, companyId: deals.companyId, ownerId: deals.ownerId, kind: pipelineStages.kind })
        .from(deals)
        .innerJoin(pipelineStages, eq(pipelineStages.id, deals.stageId))
        .where(eq(deals.id, task.dealId));
      if (d?.kind === 'open') {
        const [others] = await this.db
          .select({ n: sql<number>`count(*)::int` })
          .from(tasks)
          .where(and(eq(tasks.dealId, d.id), eq(tasks.status, 'open'), ne(tasks.id, task.id)));
        if ((others?.n ?? 0) === 0) {
          if (!input.nextStep) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: NEXT_STEP_REQUIRED });
          deal = d;
        }
      }
    }

    await this.db.update(tasks).set({ status, completedAt: this.deps.now() }).where(eq(tasks.id, task.id));
    await this.audit.record({ actorUserId: user.id, action: status === 'done' ? 'task.done' : 'task.cancel', entityType: 'task', entityId: task.id });
    if (input.nextStep) {
      await this.create(user, {
        title: input.nextStep.title,
        dueDate: input.nextStep.dueDate,
        dueTime: input.nextStep.dueTime ?? null,
        companyId: task.companyId,
        dealId: task.dealId,
        assigneeId: deal ? deal.ownerId : task.assigneeId,
      });
    }
    return { ok: true as const };
  }

  /** Uzavřený obchod: jeho otevřené kroky se zruší. */
  async cancelOpenForDeal(dealId: string) {
    await this.db
      .update(tasks)
      .set({ status: 'cancelled', completedAt: this.deps.now() })
      .where(and(eq(tasks.dealId, dealId), eq(tasks.status, 'open')));
  }

  /** Předání zákazníka: otevřené úkoly původního vlastníka u firmy přejdou na nového. */
  async transferCompany(companyId: string, fromUserId: string, toUserId: string) {
    await this.db
      .update(tasks)
      .set({ assigneeId: toUserId })
      .where(and(eq(tasks.companyId, companyId), eq(tasks.assigneeId, fromUserId), eq(tasks.status, 'open')));
  }

  // ---------------------------------------------------------------- plánovač (eskalace, připomínky)

  /** Otevřené úkoly po termínu, které ještě nebyly eskalované (aktivních uživatelů). */
  async escalationCandidates() {
    return this.db
      .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, assigneeId: tasks.assigneeId, companyId: tasks.companyId, dealId: tasks.dealId, assigneeName: users.name, companyName: companies.name })
      .from(tasks)
      .innerJoin(users, eq(users.id, tasks.assigneeId))
      .leftJoin(companies, eq(companies.id, tasks.companyId))
      .where(and(eq(tasks.status, 'open'), isNull(tasks.escalatedAt), lt(tasks.dueDate, this.today()), eq(users.isActive, true)));
  }

  async markEscalated(id: string, at: Date) {
    await this.db.update(tasks).set({ escalatedAt: at }).where(eq(tasks.id, id));
  }

  /** Eskalované otevřené úkoly daných lidí – do přehledu manažera. */
  escalatedOpen(assigneeIds: string[]): Promise<TaskDto[]> {
    if (assigneeIds.length === 0) return Promise.resolve([]);
    return this.query(and(eq(tasks.status, 'open'), isNotNull(tasks.escalatedAt), inArray(tasks.assigneeId, assigneeIds)), 50);
  }

  /** Dnešní úkoly s časem bez připomínky. */
  reminderCandidates() {
    return this.db
      .select()
      .from(tasks)
      .where(and(eq(tasks.status, 'open'), eq(tasks.dueDate, this.today()), isNotNull(tasks.dueTime), isNull(tasks.remindedAt)));
  }

  async markReminded(id: string, at: Date) {
    await this.db.update(tasks).set({ remindedAt: at }).where(eq(tasks.id, id));
  }
}
