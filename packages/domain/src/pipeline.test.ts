import { describe, expect, it } from 'vitest';
import {
  canMoveDeal,
  dealMonthlyValue,
  disciplineScore,
  isBlockedFromNewDeals,
  isOverdue,
  weekBounds,
  weeklyPaceRatio,
  weekWorkingDays,
} from './pipeline';

const lead = { kind: 'open' as const, sortOrder: 10 };
const meeting = { kind: 'open' as const, sortOrder: 30 };
const won = { kind: 'won' as const, sortOrder: 90 };
const lost = { kind: 'lost' as const, sortOrder: 100 };

describe('canMoveDeal', () => {
  it('vpřed jen se zapsanou aktivitou', () => {
    expect(canMoveDeal({ from: lead, to: meeting, hasActivitySinceStageChange: false, monthlyValue: 0 })).toEqual({ ok: false, reason: 'needsActivity' });
    expect(canMoveDeal({ from: lead, to: meeting, hasActivitySinceStageChange: true, monthlyValue: 0 })).toEqual({ ok: true });
  });
  it('zpět vždy', () => {
    expect(canMoveDeal({ from: meeting, to: lead, hasActivitySinceStageChange: false, monthlyValue: 0 })).toEqual({ ok: true });
  });
  it('prohra jen s důvodem (aktivita není nutná)', () => {
    expect(canMoveDeal({ from: lead, to: lost, hasActivitySinceStageChange: false, monthlyValue: 0 })).toEqual({ ok: false, reason: 'needsLostReason' });
    expect(canMoveDeal({ from: lead, to: lost, hasActivitySinceStageChange: false, monthlyValue: 0, lostReasonId: 'x' })).toEqual({ ok: true });
  });
  it('výhra jen s hodnotou a aktivitou', () => {
    expect(canMoveDeal({ from: meeting, to: won, hasActivitySinceStageChange: true, monthlyValue: 0 })).toEqual({ ok: false, reason: 'needsItems' });
    expect(canMoveDeal({ from: meeting, to: won, hasActivitySinceStageChange: false, monthlyValue: 100 })).toEqual({ ok: false, reason: 'needsActivity' });
    expect(canMoveDeal({ from: meeting, to: won, hasActivitySinceStageChange: true, monthlyValue: 100 })).toEqual({ ok: true });
  });
  it('uzavřený obchod ani stejná fáze', () => {
    expect(canMoveDeal({ from: won, to: lead, hasActivitySinceStageChange: true, monthlyValue: 1 })).toEqual({ ok: false, reason: 'closed' });
    expect(canMoveDeal({ from: lead, to: lead, hasActivitySinceStageChange: true, monthlyValue: 1 })).toEqual({ ok: false, reason: 'same' });
  });
});

describe('hodnota a termíny', () => {
  it('měsíční hodnota = Σ množství × cena', () => {
    expect(dealMonthlyValue([{ quantity: 3, unitPrice: 39378 }, { quantity: 2, unitPrice: 26531 }])).toBe(171196);
  });
  it('po termínu = dřív než dnes v Praze', () => {
    const now = new Date('2026-12-07T00:30:00+01:00');
    expect(isOverdue('2026-12-06', now)).toBe(true);
    expect(isOverdue('2026-12-07', now)).toBe(false);
  });
});

describe('týden', () => {
  it('pondělí až neděle', () => {
    expect(weekBounds(new Date('2026-12-09T10:00:00+01:00'))).toEqual({ monday: '2026-12-07', sunday: '2026-12-13' });
    expect(weekBounds(new Date('2026-12-13T10:00:00+01:00'))).toEqual({ monday: '2026-12-07', sunday: '2026-12-13' });
  });
  it('pracovní dny včetně svátků (Vánoce)', () => {
    expect(weekWorkingDays(new Date('2026-12-09T10:00:00+01:00'))).toEqual({ total: 5, elapsed: 3 });
    // týden 21.–27. 12. 2026: 24., 25., 26. svátky → pracovní jen po, út, st (21.–23.)
    expect(weekWorkingDays(new Date('2026-12-22T10:00:00+01:00'))).toEqual({ total: 3, elapsed: 2 });
  });
  it('průběžné plnění: ve středu stačí 3/5 cíle', () => {
    const wed = new Date('2026-12-09T10:00:00+01:00');
    expect(weeklyPaceRatio({ done: 30, target: 50 }, wed)).toBe(1);
    expect(weeklyPaceRatio({ done: 15, target: 50 }, wed)).toBe(0.5);
    expect(weeklyPaceRatio({ done: 0, target: 0 }, wed)).toBe(1);
  });
});

describe('skóre disciplíny', () => {
  const wed = new Date('2026-12-09T10:00:00+01:00');
  const onPace = { calls: { done: 30, target: 50 }, meetings: { done: 5, target: 8 }, offers: { done: 3, target: 5 } };
  it('vše v pořádku = 100', () => {
    expect(disciplineScore({ openDeals: 4, dealsWithTimelyNextStep: 4, overdueTasks: 0, weekly: onPace }, wed).score).toBe(100);
  });
  it('úkoly po termínu a zpožděné kroky snižují skóre', () => {
    const r = disciplineScore({ openDeals: 4, dealsWithTimelyNextStep: 2, overdueTasks: 3, weekly: onPace }, wed);
    expect(r.parts).toEqual({ nextSteps: 50, overdue: 40, calls: 100, activity: 100 });
    expect(r.score).toBe(68); // 0.35*50 + 0.25*40 + 0.1*100 + 0.3*100 = 67,5
  });
  it('nezapsané hovory snižují skóre', () => {
    const r = disciplineScore({ openDeals: 4, dealsWithTimelyNextStep: 4, overdueTasks: 0, unloggedCalls: 2, weekly: onPace }, wed);
    expect(r.parts.calls).toBe(50);
    expect(r.score).toBe(95);
  });
  it('nulová aktivita v týdnu', () => {
    const zero = { calls: { done: 0, target: 50 }, meetings: { done: 0, target: 8 }, offers: { done: 0, target: 5 } };
    expect(disciplineScore({ openDeals: 0, dealsWithTimelyNextStep: 0, overdueTasks: 0, weekly: zero }, wed).score).toBe(70);
  });
});

describe('Nejdřív dořeš', () => {
  it('blokuje až při víc než N úkolech po termínu', () => {
    expect(isBlockedFromNewDeals(5, 5)).toBe(false);
    expect(isBlockedFromNewDeals(6, 5)).toBe(true);
  });
});
