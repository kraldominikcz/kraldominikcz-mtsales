import { TRPCError } from '@trpc/server';
import { and, desc, eq, lte } from 'drizzle-orm';
import { digestRuns, disciplineSnapshots } from '@mtsales/db';
import { addDays, escalationRecipients, isFirstWorkingDayOfWeek, toPragueDate, weekBounds } from '@mtsales/domain';
import { cs, formatCzk, plural, type DigestDto, type DigestPayload, type DigestTaskItem, type TaskDto } from '@mtsales/shared';
import type { AppDeps } from '../../deps';
import type { AuthUser } from '../../trpc/context';
import type { ActivitiesService } from '../activities/activities.service';
import type { CallsService } from '../calls/calls.service';
import type { DisciplineService } from '../discipline/discipline.service';
import type { PipelineService } from '../pipeline/pipeline.service';
import type { TasksService } from '../tasks/tasks.service';
import type { UsersService } from '../users/users.service';
import { emailLayout, esc } from './email';
import type { NotificationsService } from './notifications.service';

type Kind = 'morning' | 'evening';

const taskItem = (t: TaskDto): DigestTaskItem => ({
  title: t.title,
  dueDate: t.dueDate,
  dueTime: t.dueTime,
  companyName: t.companyName,
  url: t.dealId ? `/obchody/${t.dealId}` : t.companyId ? `/zakaznici/${t.companyId}` : '/',
});

/**
 * Ranní (9:00) a večerní (17:00) přehled (SPEC 6.4.2) – v pracovní dny každému obchodníkovi i manažerovi,
 * manažerům navíc týmová verze; první pracovní den v týdnu i souhrn minulého týdne (SPEC 6.4.1 bod 12).
 */
export class DigestService {
  constructor(
    private readonly deps: AppDeps,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
    private readonly discipline: DisciplineService,
    private readonly tasks: TasksService,
    private readonly calls: CallsService,
    private readonly activities: ActivitiesService,
    private readonly pipeline: PipelineService,
  ) {}

  private get db() {
    return this.deps.db;
  }

  async build(user: { id: string; name: string; isManager: boolean }, kind: Kind, now: Date): Promise<DigestPayload> {
    const day = toPragueDate(now);
    const [overview, lists, unlogged, today, pipeline] = await Promise.all([
      this.discipline.overview(user.id),
      this.tasks.myTasks(user.id),
      this.calls.unlogged(user.id),
      this.activities.countsBetween(user.id, day, day),
      this.pipeline.digestPipeline(user.id, day),
    ]);
    const tomorrow = addDays(day, 1);
    let team: DigestPayload['team'] = null;
    let escalations: DigestPayload['escalations'] = null;
    const people = await this.discipline.salesPeople();
    if (user.isManager) {
      team = [];
      for (const p of people) {
        const o = await this.discipline.overview(p.id);
        team.push({ name: p.name, score: o.score, overdueTasks: o.overdueTasks, unloggedCalls: o.unloggedCalls, ...o.weekly });
      }
      team.sort((a, b) => b.score - a.score);
      const all = await this.users.list();
      const mine = all
        .filter((u) => u.id !== user.id)
        .filter((u) =>
          escalationRecipients(
            u.id,
            all.map((x) => ({ id: x.id, isActive: x.isActive, isManager: x.roles.includes('manager'), supervisorId: x.supervisorId })),
          ).includes(user.id),
        )
        .map((u) => u.id);
      escalations = (await this.tasks.escalatedOpen(mine)).map((t) => ({ title: t.title, assignee: t.assigneeName, dueDate: t.dueDate }));
    }
    let lastWeek: DigestPayload['lastWeek'] = null;
    if (kind === 'morning' && isFirstWorkingDayOfWeek(day)) {
      const { monday, sunday } = weekBounds(new Date(now.getTime() - 7 * 86_400_000));
      const rows = [];
      for (const p of people) {
        const c = await this.activities.countsBetween(p.id, monday, sunday);
        const [snap] = await this.db
          .select({ score: disciplineSnapshots.score })
          .from(disciplineSnapshots)
          .where(and(eq(disciplineSnapshots.userId, p.id), lte(disciplineSnapshots.day, sunday)))
          .orderBy(desc(disciplineSnapshots.day))
          .limit(1);
        rows.push({
          name: p.name,
          calls: c.calls,
          meetings: c.meetings,
          emails: c.emails,
          offers: c.offers,
          referrals: c.referrals,
          score: snap?.score ?? (await this.discipline.overview(p.id)).score,
        });
      }
      lastWeek = { from: monday, to: sunday, rows: rows.sort((a, b) => b.score - a.score) };
    }
    return {
      kind,
      day,
      name: user.name,
      score: overview.score,
      weekly: overview.weekly,
      today,
      overdue: lists.overdue.slice(0, 20).map(taskItem),
      todayTasks: lists.today.slice(0, 20).map(taskItem),
      tomorrowCount: lists.upcoming.filter((t) => t.dueDate === tomorrow).length,
      unloggedCalls: unlogged.map((c) => ({ companyName: c.companyName, startedAt: c.startedAt })),
      pipeline,
      team,
      escalations,
      lastWeek,
    };
  }

  /** Plánovač: rozešle přehled všem aktivním obchodníkům a manažerům (jednou za den a druh). Vrací počet vytvořených. */
  async run(kind: Kind, now: Date): Promise<number> {
    const day = toPragueDate(now);
    const recipients = (await this.users.list()).filter((u) => u.isActive && (u.roles.includes('sales') || u.roles.includes('manager')));
    let sent = 0;
    for (const u of recipients) {
      // Přehled dostane každý (SPEC 6.4.2) – ve zvonku vždy; vypnout jde jen poslání do telefonu a e-mailem.
      const prefs = await this.notifications.prefs(u.id);
      const deliver = kind === 'morning' ? prefs.morningDigest : prefs.eveningDigest;
      const payload = await this.build({ id: u.id, name: u.name, isManager: u.roles.includes('manager') }, kind, now);
      const [run] = await this.db
        .insert(digestRuns)
        .values({ userId: u.id, kind, day, payload })
        .onConflictDoNothing()
        .returning({ id: digestRuns.id });
      if (!run) continue;
      const url = `/prehled/${run.id}`;
      const headline = this.headline(payload);
      const title = kind === 'morning' ? 'Ranní přehled' : 'Večerní přehled';
      await this.notifications.notify(u.id, {
        kind: 'digest',
        title,
        body: headline,
        url,
        push: deliver ? { title, body: headline } : null,
        email: deliver && {
          subject: `${title} ${this.dayLabel(day)} – ${headline}`,
          html: this.renderHtml(payload, new URL(url, this.deps.config.APP_PUBLIC_URL).toString()),
          text: `${title}: ${headline}\n\n${new URL(url, this.deps.config.APP_PUBLIC_URL).toString()}`,
        },
        dedupeKey: `digest:${kind}:${day}:${u.id}`,
      });
      sent++;
    }
    return sent;
  }

  /** Krátké shrnutí bez osobních údajů – push a předmět e-mailu. */
  headline(p: DigestPayload): string {
    const parts: string[] = [];
    if (p.kind === 'morning') {
      parts.push(`${p.todayTasks.length} ${plural(p.todayTasks.length, 'úkol', 'úkoly', 'úkolů')} na dnes`);
      if (p.overdue.length) parts.push(`${p.overdue.length} po termínu`);
    } else {
      parts.push(`dnes ${p.today.calls} ${plural(p.today.calls, 'hovor', 'hovory', 'hovorů')}, ${p.today.meetings} ${plural(p.today.meetings, 'schůzka', 'schůzky', 'schůzek')}`);
      if (p.unloggedCalls.length) parts.push(`${p.unloggedCalls.length} nezapsaných`);
      if (p.overdue.length) parts.push(`${p.overdue.length} po termínu`);
    }
    parts.push(`skóre ${p.score}`);
    return parts.join(', ');
  }

  private dayLabel(day: string) {
    const [y, m, d] = day.split('-').map(Number);
    return `${d}. ${m}. ${y}`;
  }

  renderHtml(p: DigestPayload, link: string): string {
    const h = (t: string) => `<h2 style="font-size:16px;margin:20px 0 8px">${esc(t)}</h2>`;
    const li = (items: string[]) => (items.length ? `<ul style="padding-left:18px;margin:0">${items.map((i) => `<li style="margin:2px 0">${i}</li>`).join('')}</ul>` : '<p style="color:#888;margin:0">—</p>');
    const task = (t: DigestTaskItem) => `${esc(t.title)}${t.companyName ? ` <span style="color:#888">– ${esc(t.companyName)}</span>` : ''}${t.dueTime ? ` (${t.dueTime})` : ''}`;
    const w = p.weekly;
    let html = `<p>Dobrý den, ${esc(p.name.split(' ')[0] ?? p.name)}. Skóre disciplíny: <b>${p.score}</b>.</p>`;
    html += h('Tento týden') + li([`Hovory ${w.calls.done} / ${w.calls.target}`, `Schůzky ${w.meetings.done} / ${w.meetings.target}`, `Nabídky ${w.offers.done} / ${w.offers.target}`]);
    if (p.kind === 'evening') {
      const t = p.today;
      html += h('Dnes') + li([`Hovory ${t.calls} (dovoláno ${t.reached})`, `Schůzky ${t.meetings}`, `E-maily ${t.emails}`, `Nabídky ${t.offers}`, `Doporučení ${t.referrals}`]);
    }
    if (p.overdue.length) html += h(`Po termínu (${p.overdue.length})`) + li(p.overdue.map(task));
    html += h(p.kind === 'morning' ? `Dnes v plánu (${p.todayTasks.length})` : `Nesplněné z dneška (${p.todayTasks.length})`) + li(p.todayTasks.map(task));
    if (p.kind === 'evening') html += `<p style="margin:8px 0 0">Na zítřek: ${p.tomorrowCount} ${plural(p.tomorrowCount, 'úkol', 'úkoly', 'úkolů')}.</p>`;
    if (p.unloggedCalls.length) html += h(`Nezapsané hovory (${p.unloggedCalls.length})`) + li(p.unloggedCalls.map((c) => esc(c.companyName)));
    const pl = p.pipeline;
    html += h('Rozpracované obchody') + li(pl.stages.map((s) => `${esc(s.name)}: ${s.count} (${esc(formatCzk(s.value))}/měs.)`));
    if (pl.stale.length) html += h(`Bez aktivity déle než ${pl.staleDays} dní`) + li(pl.stale.map((d) => `${esc(d.title)} – ${esc(d.companyName)} (${d.days} dní)`));
    if (p.kind === 'evening' && (pl.moved || pl.won.length || pl.lost.length)) {
      html += h('Dnes v obchodech') + li([
        `Posunuto: ${pl.moved}`,
        ...pl.won.map((d) => `Vyhráno: ${esc(d.title)} (${esc(formatCzk(d.value))}/měs.)`),
        ...pl.lost.map((d) => `Prohráno: ${esc(d.title)}${d.reason ? ` – ${esc(d.reason)}` : ''}`),
      ]);
    }
    if (p.escalations?.length) html += h(`Eskalace (${p.escalations.length})`) + li(p.escalations.map((e) => `${esc(e.title)} – ${esc(e.assignee)} (termín ${this.dayLabel(e.dueDate)})`));
    if (p.team) {
      html += h('Tým') + li(p.team.map((r) => `${esc(r.name)}: skóre ${r.score}, hovory ${r.calls.done}/${r.calls.target}, schůzky ${r.meetings.done}/${r.meetings.target}, nabídky ${r.offers.done}/${r.offers.target}${r.overdueTasks ? `, po termínu ${r.overdueTasks}` : ''}${r.unloggedCalls ? `, nezapsané hovory ${r.unloggedCalls}` : ''}`));
    }
    if (p.lastWeek) {
      html += h(`Minulý týden (${this.dayLabel(p.lastWeek.from)} – ${this.dayLabel(p.lastWeek.to)})`) + li(p.lastWeek.rows.map((r) => `${esc(r.name)}: skóre ${r.score}, hovory ${r.calls}, schůzky ${r.meetings}, nabídky ${r.offers}, e-maily ${r.emails}, doporučení ${r.referrals}`));
    }
    return emailLayout({ title: `${p.kind === 'morning' ? 'Ranní' : 'Večerní'} přehled – ${this.dayLabel(p.day)}`, bodyHtml: html, buttonUrl: link, buttonLabel: 'Otevřít v mtSALES' });
  }

  /** Zobrazení přehledu v aplikaci – jen vlastní. */
  async get(user: AuthUser, id: string): Promise<DigestDto> {
    const row = await this.db.query.digestRuns.findFirst({ where: eq(digestRuns.id, id) });
    if (!row || row.userId !== user.id) throw new TRPCError({ code: 'NOT_FOUND', message: cs.errors.notFound });
    return { id: row.id, kind: row.kind, day: row.day, payload: row.payload as DigestPayload };
  }

  /** Poslední přehledy uživatele. */
  async recent(user: AuthUser) {
    const rows = await this.db
      .select({ id: digestRuns.id, kind: digestRuns.kind, day: digestRuns.day })
      .from(digestRuns)
      .where(eq(digestRuns.userId, user.id))
      .orderBy(desc(digestRuns.createdAt))
      .limit(14);
    return rows;
  }
}
