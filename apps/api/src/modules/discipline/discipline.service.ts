import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { activityTargets, appSettings, userRoles, users } from '@mtsales/db';
import { disciplineScore, isBlockedFromNewDeals } from '@mtsales/domain';
import { cs, type DisciplineDto, type DisciplineSettingsDto, type MyDayDto, type TeamMemberDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { ActivitiesService } from '../activities/activities.service';
import type { AuditService } from '../audit/audit.service';
import type { PipelineService } from '../pipeline/pipeline.service';
import type { TasksService } from '../tasks/tasks.service';

type Targets = { calls: number; meetings: number; offers: number };
const DEFAULTS = { overdueBlockThreshold: 5, defaultTargets: { calls: 50, meetings: 8, offers: 5 } as Targets };

/** Disciplína aktivit – „přirozený tlak“ (SPEC 6.4.1): skóre, týdenní cíle, Můj den, tým. */
export class DisciplineService {
  constructor(
    private readonly deps: AppDeps,
    private readonly audit: AuditService,
    private readonly tasks: TasksService,
    private readonly pipeline: PipelineService,
    private readonly activities: ActivitiesService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  private async setting<T>(key: string, fallback: T): Promise<T> {
    const row = await this.db.query.appSettings.findFirst({ where: eq(appSettings.key, key) });
    return (row?.value as T | undefined) ?? fallback;
  }

  async threshold(): Promise<number> {
    return Number(await this.setting('discipline.overdueBlockThreshold', DEFAULTS.overdueBlockThreshold));
  }

  async targetsFor(userId: string): Promise<Targets> {
    const own = await this.db.query.activityTargets.findFirst({ where: eq(activityTargets.userId, userId) });
    if (own) return { calls: own.calls, meetings: own.meetings, offers: own.offers };
    return this.setting('discipline.defaultTargets', DEFAULTS.defaultTargets);
  }

  /** Pro modul pipeline: blokace „Nejdřív dořeš“. */
  blockCheck = async (userId: string) => ({ overdue: await this.tasks.countOverdue(userId), threshold: await this.threshold() });

  async overview(userId: string): Promise<DisciplineDto> {
    const [overdue, threshold, stats, counts, targets] = await Promise.all([
      this.tasks.countOverdue(userId),
      this.threshold(),
      this.pipeline.nextStepStats(userId),
      this.activities.weekCounts(userId),
      this.targetsFor(userId),
    ]);
    const weekly = {
      calls: { done: counts.calls, target: targets.calls },
      meetings: { done: counts.meetings, target: targets.meetings },
      offers: { done: counts.offers, target: targets.offers },
    };
    const s = disciplineScore(
      { openDeals: stats.openDeals, dealsWithTimelyNextStep: stats.timely, overdueTasks: overdue, weekly },
      this.deps.now(),
    );
    return {
      score: s.score,
      parts: s.parts,
      weekly,
      overdueTasks: overdue,
      openDeals: stats.openDeals,
      blocked: isBlockedFromNewDeals(overdue, threshold),
      threshold,
    };
  }

  async myDay(user: AuthUser): Promise<MyDayDto> {
    const [discipline, lists] = await Promise.all([this.overview(user.id), this.tasks.myTasks(user.id)]);
    return { discipline, ...lists };
  }

  /** Skóre vidí celý tým, manažery nevyjímaje (SPEC 6.4.1 bod 7). */
  async team(): Promise<TeamMemberDto[]> {
    const rows = await this.db
      .selectDistinct({ id: users.id, name: users.name })
      .from(users)
      .innerJoin(userRoles, eq(userRoles.userId, users.id))
      .where(and(eq(users.isActive, true), eq(userRoles.role, 'sales')))
      .orderBy(asc(users.name));
    const out: TeamMemberDto[] = [];
    for (const r of rows) out.push({ userId: r.id, name: r.name, ...(await this.overview(r.id)) });
    return out.sort((a, b) => b.score - a.score);
  }

  async settings(): Promise<DisciplineSettingsDto> {
    const own = await this.db.select().from(activityTargets);
    return {
      overdueBlockThreshold: await this.threshold(),
      defaultTargets: await this.setting('discipline.defaultTargets', DEFAULTS.defaultTargets),
      userTargets: own.map((t) => ({ userId: t.userId, calls: t.calls, meetings: t.meetings, offers: t.offers })),
    };
  }

  private assertManager(user: AuthUser) {
    if (!user.permissions.has('settings.manage')) throw new TRPCError({ code: 'FORBIDDEN', message: cs.errors.forbidden });
  }

  async saveSettings(user: AuthUser, input: { overdueBlockThreshold: number; defaultTargets: Targets }) {
    this.assertManager(user);
    for (const [key, value] of [
      ['discipline.overdueBlockThreshold', input.overdueBlockThreshold],
      ['discipline.defaultTargets', input.defaultTargets],
    ] as const) {
      await this.db.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
    }
    await this.audit.record({ actorUserId: user.id, action: 'settings.discipline', entityType: 'settings' });
    return this.settings();
  }

  async setUserTargets(user: AuthUser, input: Targets & { userId: string }) {
    this.assertManager(user);
    const { userId, ...targets } = input;
    await this.db.insert(activityTargets).values({ userId, ...targets }).onConflictDoUpdate({ target: activityTargets.userId, set: targets });
    await this.audit.record({ actorUserId: user.id, action: 'settings.targets', entityType: 'user', entityId: userId });
    return this.settings();
  }
}
