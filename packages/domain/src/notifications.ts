import { addDays, dayOfWeek, isWorkingDay, toPragueParts, workingDaysBetween, type IsoDate } from './workCalendar';

/**
 * Plán úloh pro plánovač (ARCHITECTURE 13, A15). Vše v pražském čase.
 * - `daily`: jednou denně v `at` (HH:MM); po výpadku serveru se doběhne do `catchUpMinutes`.
 * - `interval`: každých N minut.
 */
export type JobSchedule =
  | { kind: 'daily'; at: string; workingDaysOnly: boolean; catchUpMinutes: number }
  | { kind: 'interval'; everyMinutes: number; workingDaysOnly: boolean };

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/**
 * Termín („slot“), který má úloha právě teď odpracovat, nebo null.
 * Stejný slot se v DB spustí jen jednou (`job_runs`), takže lze volat každou minutu i z více serverů.
 */
export function jobSlot(schedule: JobSchedule, now: Date): string | null {
  const { date, hour, minute } = toPragueParts(now);
  if (schedule.workingDaysOnly && !isWorkingDay(date)) return null;
  const current = hour * 60 + minute;
  if (schedule.kind === 'daily') {
    const at = toMinutes(schedule.at);
    if (current < at || current >= at + schedule.catchUpMinutes) return null;
    return `${date}T${schedule.at}`;
  }
  const slot = Math.floor(current / schedule.everyMinutes) * schedule.everyMinutes;
  return `${date}T${hhmm(slot)}`;
}

/** První pracovní den týdne (obvykle pondělí; po svátku úterý) – den týdenního souhrnu týmu (SPEC 6.4.1 bod 12). */
export function isFirstWorkingDayOfWeek(date: IsoDate): boolean {
  if (!isWorkingDay(date)) return false;
  const sinceMonday = (dayOfWeek(date) + 6) % 7; // dayOfWeek: 0 = neděle … 6 = sobota
  for (let d = addDays(date, -sinceMonday); d < date; d = addDays(d, 1)) {
    if (isWorkingDay(d)) return false;
  }
  return true;
}

/** Úkol s termínem `dueDate` se eskaluje, když od termínu uplynuly 2 pracovní dny (SPEC 6.4, Q11). */
export function taskEscalationDue(dueDate: IsoDate, now: Date, days = 2): boolean {
  const today = toPragueParts(now).date;
  if (!isWorkingDay(today)) return false;
  return workingDaysBetween(dueDate, today) >= days;
}

export interface EscalationUser {
  id: string;
  isActive: boolean;
  isManager: boolean;
  supervisorId: string | null;
}

/**
 * Komu jde eskalace (SPEC 6.4.1 bod 11): nadřízenému; když ho nemá, není aktivní nebo je to on sám,
 * ostatním aktivním manažerům – nikdo eskalaci neunikne.
 */
export function escalationRecipients(assigneeId: string, users: EscalationUser[]): string[] {
  const assignee = users.find((u) => u.id === assigneeId);
  const supervisor = assignee?.supervisorId ? users.find((u) => u.id === assignee.supervisorId) : undefined;
  if (supervisor && supervisor.isActive && supervisor.id !== assigneeId) return [supervisor.id];
  return users.filter((u) => u.isManager && u.isActive && u.id !== assigneeId).map((u) => u.id);
}

/** Za kolik minut po kliknutí na číslo připomenout nezapsaný hovor (SPEC 6.6). */
export const CALL_REMINDER_MINUTES = 15;

/** Nezapsaný hovor = pokus starší 15 minut bez zápisu. */
export function isCallUnlogged(attempt: { status: string; startedAt: Date }, now: Date): boolean {
  return attempt.status === 'pending' && now.getTime() - attempt.startedAt.getTime() >= CALL_REMINDER_MINUTES * 60_000;
}

/** Připomínka nezapsaného hovoru: jednou, 15 minut po kliknutí, jen v pracovní den. */
export function callReminderDue(
  attempt: { status: string; startedAt: Date; remindedAt: Date | null },
  now: Date,
): boolean {
  return attempt.remindedAt === null && isCallUnlogged(attempt, now) && isWorkingDay(toPragueParts(now).date);
}

/** Kolik minut před úkolem s časem připomenout. */
export const TASK_REMINDER_MINUTES = 15;

/**
 * Připomínka úkolu s časem: v den termínu od 15 minut před časem do hodiny po něm, jednou, jen v pracovní den.
 * Úkoly bez času připomíná ranní přehled.
 */
export function taskReminderDue(
  task: { status: string; dueDate: IsoDate; dueTime: string | null; remindedAt: Date | null },
  now: Date,
): boolean {
  if (task.status !== 'open' || !task.dueTime || task.remindedAt) return false;
  const { date, hour, minute } = toPragueParts(now);
  if (date !== task.dueDate || !isWorkingDay(date)) return false;
  const diff = toMinutes(task.dueTime) - (hour * 60 + minute);
  return diff <= TASK_REMINDER_MINUTES && diff >= -60;
}
