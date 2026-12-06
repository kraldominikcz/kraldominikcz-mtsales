import { escalationRecipients, taskEscalationDue, taskReminderDue } from '@mtsales/domain';
import type { AppDeps } from '../../deps';
import type { TasksService } from '../tasks/tasks.service';
import type { UsersService } from '../users/users.service';
import { emailLayout, esc } from './email';
import type { NotificationsService } from './notifications.service';

const formatDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}. ${m}. ${y}`;
};

/** Eskalace a připomínky úkolů (SPEC 6.4) – spouští plánovač. */
export class TaskAlertsService {
  constructor(
    private readonly deps: AppDeps,
    private readonly notifications: NotificationsService,
    private readonly tasks: TasksService,
    private readonly users: UsersService,
  ) {}

  /** Úkoly 2 pracovní dny po termínu → nadřízenému, případně ostatním manažerům (SPEC 6.4.1 bod 11). */
  async runEscalations(now: Date): Promise<number> {
    const candidates = (await this.tasks.escalationCandidates()).filter((t) => taskEscalationDue(t.dueDate, now));
    if (candidates.length === 0) return 0;
    const all = (await this.users.list()).map((u) => ({
      id: u.id,
      isActive: u.isActive,
      isManager: u.roles.includes('manager'),
      supervisorId: u.supervisorId,
    }));
    let sent = 0;
    for (const t of candidates) {
      const url = t.dealId ? `/obchody/${t.dealId}` : t.companyId ? `/zakaznici/${t.companyId}` : '/tym';
      const body = `Úkol „${t.title}“${t.companyName ? ` (${t.companyName})` : ''} má ${t.assigneeName} 2 pracovní dny po termínu ${formatDay(t.dueDate)}.`;
      for (const recipient of escalationRecipients(t.assigneeId, all)) {
        const id = await this.notifications.notify(recipient, {
          kind: 'escalation',
          title: 'Eskalace úkolu po termínu',
          body,
          url,
          push: { title: 'Eskalace', body: 'Úkol kolegy je 2 pracovní dny po termínu.' },
          email: {
            subject: 'Eskalace: úkol 2 pracovní dny po termínu',
            html: emailLayout({ title: 'Eskalace úkolu po termínu', bodyHtml: `<p>${esc(body)}</p>`, buttonUrl: new URL(url, this.deps.config.APP_PUBLIC_URL).toString() }),
            text: body,
          },
          dedupeKey: `escalation:${t.id}:${recipient}`,
        });
        if (id) sent++;
      }
      // I bez příjemce (jediný manažer) se úkol označí, aby se kontrola neopakovala.
      await this.tasks.markEscalated(t.id, now);
    }
    return sent;
  }

  /** Úkoly s časem: připomínka 15 minut předem (push + zvonek). */
  async runTaskReminders(now: Date): Promise<number> {
    let sent = 0;
    for (const t of await this.tasks.reminderCandidates()) {
      if (!taskReminderDue(t, now)) continue;
      const url = t.dealId ? `/obchody/${t.dealId}` : t.companyId ? `/zakaznici/${t.companyId}` : '/';
      await this.notifications.notify(t.assigneeId, {
        kind: 'task_due',
        title: `V ${t.dueTime}: ${t.title}`,
        body: 'Úkol začíná za chvíli.',
        url,
        push: { title: `Úkol v ${t.dueTime}`, body: 'Za chvíli vás čeká naplánovaný úkol.' },
        email: null,
        dedupeKey: `task-reminder:${t.id}:${t.dueDate}:${t.dueTime}`,
      });
      await this.tasks.markReminded(t.id, now);
      sent++;
    }
    return sent;
  }
}
