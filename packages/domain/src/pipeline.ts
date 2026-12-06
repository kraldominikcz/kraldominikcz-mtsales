import { addDays, dayOfWeek, isWorkingDay, toPragueDate, type IsoDate } from './workCalendar';

/**
 * Pravidla pipeline a disciplíny (SPEC 6.3, 6.4.1). Čisté funkce bez I/O.
 */

export type StageKind = 'open' | 'won' | 'lost';
export interface StageRef {
  kind: StageKind;
  sortOrder: number;
}

export type MoveRejection =
  | 'closed' // obchod je uzavřený
  | 'same' // stejná fáze
  | 'needsActivity' // posun vpřed bez zapsané aktivity od posledního posunu
  | 'needsLostReason' // prohra bez důvodu
  | 'needsItems'; // výhra bez produktů a hodnoty

export const MOVE_REJECTION_MESSAGES: Record<MoveRejection, string> = {
  closed: 'Obchod je uzavřený.',
  same: 'Obchod už v této fázi je.',
  needsActivity: 'Nejdřív zapište aktivitu (hovor, schůzku, e-mail…) – bez ní obchod do další fáze neposunete.',
  needsLostReason: 'U prohraného obchodu je povinný důvod.',
  needsItems: 'Vyhraný obchod musí mít produkty a hodnotu.',
};

export function canMoveDeal(input: {
  from: StageRef;
  to: StageRef;
  /** Je u firmy zapsaná aktivita po posledním posunu obchodu? */
  hasActivitySinceStageChange: boolean;
  lostReasonId?: string | null;
  monthlyValue: number;
}): { ok: true } | { ok: false; reason: MoveRejection } {
  const { from, to } = input;
  if (from.kind !== 'open') return { ok: false, reason: 'closed' };
  if (to.kind === 'open' && to.sortOrder === from.sortOrder) return { ok: false, reason: 'same' };
  if (to.kind === 'lost') return input.lostReasonId ? { ok: true } : { ok: false, reason: 'needsLostReason' };
  if (to.kind === 'won') {
    if (input.monthlyValue <= 0) return { ok: false, reason: 'needsItems' };
    return input.hasActivitySinceStageChange ? { ok: true } : { ok: false, reason: 'needsActivity' };
  }
  // Vpřed jen s aktivitou, zpět vždy.
  if (to.sortOrder > from.sortOrder && !input.hasActivitySinceStageChange) return { ok: false, reason: 'needsActivity' };
  return { ok: true };
}

/** Měsíční hodnota obchodu v haléřích = Σ množství × cena. */
export function dealMonthlyValue(items: { quantity: number; unitPrice: number }[]): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
}

/** Termín úkolu je po termínu, pokud je dřív než dnes (pražský čas). */
export function isOverdue(dueDate: IsoDate, now: Date = new Date()): boolean {
  return dueDate < toPragueDate(now);
}

/** Pondělí a neděle aktuálního týdne (pražský čas). */
export function weekBounds(now: Date = new Date()): { monday: IsoDate; sunday: IsoDate } {
  const today = toPragueDate(now);
  const dow = dayOfWeek(today); // 0 = neděle
  const monday = addDays(today, dow === 0 ? -6 : 1 - dow);
  return { monday, sunday: addDays(monday, 6) };
}

/** Pracovní dny v týdnu celkem a kolik jich už proběhlo (včetně dneška). */
export function weekWorkingDays(now: Date = new Date()): { total: number; elapsed: number } {
  const { monday } = weekBounds(now);
  const today = toPragueDate(now);
  let total = 0;
  let elapsed = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (!isWorkingDay(d)) continue;
    total++;
    if (d <= today) elapsed++;
  }
  return { total, elapsed };
}

export interface WeeklyMetric {
  done: number;
  target: number;
}

/**
 * Plnění týdenního cíle průběžně: očekávaný stav = cíl × (uplynulé pracovní dny / všechny pracovní dny).
 * Vrací 0–1 (1 = v plánu nebo nad plánem).
 */
export function weeklyPaceRatio(metric: WeeklyMetric, now: Date = new Date()): number {
  const { total, elapsed } = weekWorkingDays(now);
  if (metric.target <= 0 || total === 0) return 1;
  const expected = (metric.target * elapsed) / total;
  if (expected <= 0) return 1;
  return Math.min(1, metric.done / expected);
}

export interface DisciplineInput {
  openDeals: number;
  /** Otevřené obchody, jejichž další krok není po termínu. */
  dealsWithTimelyNextStep: number;
  overdueTasks: number;
  /** Nezapsané hovory (pokusy starší 15 minut bez zápisu), krok 1d. */
  unloggedCalls?: number;
  weekly: { calls: WeeklyMetric; meetings: WeeklyMetric; offers: WeeklyMetric };
}

export interface DisciplineScore {
  score: number;
  parts: { nextSteps: number; overdue: number; calls: number; activity: number };
}

/** Váhy skóre disciplíny (SPEC 6.4.1 bod 7). */
export const DISCIPLINE_WEIGHTS = { nextSteps: 0.35, overdue: 0.25, calls: 0.1, activity: 0.3 } as const;
/** Každý úkol po termínu ubere 20 bodů z části „úkoly po termínu“. */
export const OVERDUE_PENALTY = 20;
/** Každý nezapsaný hovor ubere 25 bodů z části „zapsané hovory“. */
export const UNLOGGED_CALL_PENALTY = 25;

/**
 * Skóre disciplíny 0–100:
 * - 35 % další kroky včas (podíl otevřených obchodů s dalším krokem, který není po termínu),
 * - 25 % úkoly po termínu (100 − 20 za každý, min. 0),
 * - 10 % zapsané hovory (100 − 25 za každý nezapsaný, min. 0),
 * - 30 % průběžné plnění týdenních cílů (hovory, schůzky, nabídky – průměr).
 */
export function disciplineScore(input: DisciplineInput, now: Date = new Date()): DisciplineScore {
  const nextSteps = input.openDeals === 0 ? 100 : (100 * input.dealsWithTimelyNextStep) / input.openDeals;
  const overdue = Math.max(0, 100 - OVERDUE_PENALTY * input.overdueTasks);
  const calls = Math.max(0, 100 - UNLOGGED_CALL_PENALTY * (input.unloggedCalls ?? 0));
  const ratios = [input.weekly.calls, input.weekly.meetings, input.weekly.offers].map((m) => weeklyPaceRatio(m, now));
  const activity = (100 * ratios.reduce((a, b) => a + b, 0)) / ratios.length;
  const w = DISCIPLINE_WEIGHTS;
  const score = w.nextSteps * nextSteps + w.overdue * overdue + w.calls * calls + w.activity * activity;
  return {
    score: Math.round(score),
    parts: { nextSteps: Math.round(nextSteps), overdue: Math.round(overdue), calls: Math.round(calls), activity: Math.round(activity) },
  };
}

/** Režim „Nejdřív dořeš“: víc než N úkolů po termínu → nelze zakládat nové obchody (SPEC 6.4.1 bod 6). */
export function isBlockedFromNewDeals(overdueTasks: number, threshold: number): boolean {
  return overdueTasks > threshold;
}
