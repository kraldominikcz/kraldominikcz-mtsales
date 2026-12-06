import { TRPCError } from '@trpc/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MOVE_REJECTION_MESSAGES } from '@mtsales/domain';
import { NEXT_STEP_REQUIRED } from '@mtsales/shared';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(async () => {
  await h.close();
});

const err = (p: Promise<unknown>) =>
  p.then(
    () => 'OK',
    (e: unknown) => (e instanceof TRPCError ? `${e.code}: ${e.message}` : String(e)),
  );

const HOUR = 3_600_000;
// Hodiny harnessu: pondělí 23. 11. 2026 9:00.
const NEXT = { title: 'Zavolat jednateli', dueDate: '2026-11-25' };

async function setup() {
  const anna = await h.onboardUser({ name: 'Anna Obchodní', roles: ['sales'] });
  const boris = await h.onboardUser({ name: 'Boris Kolega', roles: ['sales'] });
  const mgr = await h.onboardUser({ name: 'Marta Manažerka', roles: ['manager', 'sales'] });
  const a = await h.caller({ accessToken: anna.session.accessToken });
  const b = await h.caller({ accessToken: boris.session.accessToken });
  const m = await h.caller({ accessToken: mgr.session.accessToken });
  const { id: companyId } = await a.customers.create({ ico: '12345679' });
  const stages = await a.pipeline.stages();
  const stage = (name: string) => stages.find((s) => s.name === name)!.id;
  return { anna, boris, mgr, a, b, m, companyId, stage };
}

describe('obchody a pravidla posunu fáze', () => {
  it('nový obchod: vlastník firmy, fáze Lead, povinný další krok', async () => {
    const { a, companyId } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: '5 SIM + internet', nextStep: NEXT });
    const d = await a.pipeline.get({ id });
    expect(d.ownerName).toBe('Anna Obchodní');
    expect(d.stageId).toBe((await a.pipeline.stages())[0]!.id);
    expect(d.nextStep?.title).toBe('Zavolat jednateli');
    expect(d.tasks).toHaveLength(1);
  });

  it('posun vpřed jen se zapsanou aktivitou po posledním posunu; zpět vždy', async () => {
    const { a, companyId, stage } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    expect(await err(a.pipeline.move({ id, stageId: stage('Kontaktován') }))).toBe(
      `PRECONDITION_FAILED: ${MOVE_REJECTION_MESSAGES.needsActivity}`,
    );
    h.clock.advance(HOUR);
    await a.activities.create({ type: 'call', companyId, dealId: id, outcome: 'reached', durationMin: 5 });
    expect(await err(a.pipeline.move({ id, stageId: stage('Kontaktován') }))).toBe('OK');
    h.clock.advance(HOUR);
    // stará aktivita už nestačí
    expect(await err(a.pipeline.move({ id, stageId: stage('Schůzka') }))).toContain('PRECONDITION_FAILED');
    expect(await err(a.pipeline.move({ id, stageId: stage('Lead') }))).toBe('OK');
    const d = await a.pipeline.get({ id });
    expect(d.history.map((x) => x.toStage)).toEqual(['Lead', 'Kontaktován', 'Lead']);
  });

  it('prohra jen s důvodem; zruší otevřené kroky; uzavřený obchod nejde posunout', async () => {
    const { a, companyId, stage } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    expect(await err(a.pipeline.move({ id, stageId: stage('Prohráno') }))).toBe(
      `PRECONDITION_FAILED: ${MOVE_REJECTION_MESSAGES.needsLostReason}`,
    );
    const [reason] = await a.pipeline.lostReasons();
    await a.pipeline.move({ id, stageId: stage('Prohráno'), lostReasonId: reason!.id, lostNote: 'Zůstali u O2' });
    const d = await a.pipeline.get({ id });
    expect(d.stageKind).toBe('lost');
    expect(d.lostReason).toBe('Cena');
    expect(d.tasks.every((t) => t.status === 'cancelled')).toBe(true);
    expect(await err(a.pipeline.move({ id, stageId: stage('Lead') }))).toBe(`PRECONDITION_FAILED: ${MOVE_REJECTION_MESSAGES.closed}`);
  });

  it('výhra jen s produkty a aktivitou', async () => {
    const { a, companyId, stage } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    h.clock.advance(HOUR);
    await a.activities.create({ type: 'meeting', companyId, dealId: id });
    expect(await err(a.pipeline.move({ id, stageId: stage('Vyhráno') }))).toBe(`PRECONDITION_FAILED: ${MOVE_REJECTION_MESSAGES.needsItems}`);
    await a.pipeline.setItems({ id, items: [{ category: 'mobile_tariff', name: 'Business Super', quantity: 3, unitPrice: 39378 }] });
    expect(await err(a.pipeline.move({ id, stageId: stage('Vyhráno') }))).toBe('OK');
    const d = await a.pipeline.get({ id });
    expect(d.monthlyValue).toBe(118134);
    expect(d.closedAt).not.toBeNull();
  });
});

describe('další krok je vždy naplánovaný', () => {
  it('poslední krok otevřeného obchodu nejde splnit bez dalšího', async () => {
    const { a, companyId } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    const taskId = (await a.pipeline.get({ id })).nextStep!.taskId;
    expect(await err(a.tasks.complete({ id: taskId }))).toBe(`PRECONDITION_FAILED: ${NEXT_STEP_REQUIRED}`);
    expect(await err(a.tasks.cancel({ id: taskId }))).toBe(`PRECONDITION_FAILED: ${NEXT_STEP_REQUIRED}`);
    await a.tasks.complete({ id: taskId, nextStep: { title: 'Poslat nabídku', dueDate: '2026-11-27', dueTime: '10:00' } });
    const d = await a.pipeline.get({ id });
    expect(d.nextStep?.title).toBe('Poslat nabídku');
    expect(d.tasks.filter((t) => t.status === 'done')).toHaveLength(1);
  });

  it('má-li obchod víc kroků, jeden jde splnit bez dalšího', async () => {
    const { a, companyId } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    const { id: second } = await a.tasks.create({ title: 'Připravit podklady', dueDate: '2026-11-24', dealId: id, companyId });
    expect(await err(a.tasks.complete({ id: second }))).toBe('OK');
  });
});

describe('viditelnost (SPEC 5.1)', () => {
  it('obchod vidí jen vlastník a manažer', async () => {
    const { a, b, m, companyId } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    expect(await err(b.pipeline.get({ id }))).toContain('FORBIDDEN');
    expect(await b.pipeline.list({ scope: 'all' })).toHaveLength(0); // obchodník „all“ nedostane
    expect(await m.pipeline.list({ scope: 'all' })).toHaveLength(1);
    expect(await err(b.pipeline.move({ id, stageId: (await b.pipeline.stages())[1]!.id }))).toContain('FORBIDDEN');
  });

  it('historii firmy vidí vlastník; kolega jen datum poslední aktivity', async () => {
    const { a, b, companyId } = await setup();
    await a.activities.create({ type: 'call', companyId, note: 'Domluvena schůzka' });
    const asOwner = await a.activities.companyHistory({ companyId });
    expect(asOwner.canSeeDetails).toBe(true);
    expect(asOwner.activities[0]?.note).toBe('Domluvena schůzka');
    const asColleague = await b.activities.companyHistory({ companyId });
    expect(asColleague).toMatchObject({ canSeeDetails: false, activities: [], tasks: [] });
    expect(asColleague.lastActivityAt).not.toBeNull();
  });

  it('kolega nezapíše aktivitu k cizí firmě; aktivita do budoucna neprojde', async () => {
    const { a, b, companyId } = await setup();
    expect(await err(b.activities.create({ type: 'call', companyId }))).toContain('FORBIDDEN');
    expect(await err(a.activities.create({ type: 'call', companyId, occurredAt: '2026-12-31T10:00:00+01:00' }))).toContain('BAD_REQUEST');
  });
});

describe('disciplína', () => {
  it('„Nejdřív dořeš“: s více úkoly po termínu nejde založit obchod', async () => {
    const { a, m, companyId } = await setup();
    await m.discipline.saveSettings({ overdueBlockThreshold: 1, defaultTargets: { calls: 50, meetings: 8, offers: 5 } });
    await a.tasks.create({ title: 'Starý úkol 1', dueDate: '2026-11-18', companyId });
    await a.tasks.create({ title: 'Starý úkol 2', dueDate: '2026-11-19', companyId });
    const blocked = await err(a.pipeline.create({ companyId, title: 'Nový', nextStep: NEXT }));
    expect(blocked).toContain('PRECONDITION_FAILED: Nejdřív dořešte úkoly po termínu (2)');
    const day = await a.discipline.myDay();
    expect(day.discipline.blocked).toBe(true);
    expect(day.overdue.map((t) => t.title)).toEqual(['Starý úkol 1', 'Starý úkol 2']);
    await m.discipline.saveSettings({ overdueBlockThreshold: 5, defaultTargets: { calls: 50, meetings: 8, offers: 5 } });
  });

  it('skóre: týdenní aktivity, úkoly po termínu a další kroky; tým vidí všichni', async () => {
    const { a, b, m, companyId, anna } = await setup();
    await m.discipline.setUserTargets({ userId: anna.user.id, calls: 5, meetings: 1, offers: 1 });
    // pondělí 9:00 → 1 z 5 pracovních dnů → očekávaný stav = 1/5 cíle
    await a.activities.create({ type: 'call', companyId });
    await a.activities.create({ type: 'meeting', companyId });
    await a.activities.create({ type: 'offer', companyId });
    await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    const ok = (await a.discipline.myDay()).discipline;
    expect(ok.weekly).toEqual({ calls: { done: 1, target: 5 }, meetings: { done: 1, target: 1 }, offers: { done: 1, target: 1 } });
    expect(ok.score).toBe(100);

    await a.tasks.create({ title: 'Po termínu', dueDate: '2026-11-20', companyId });
    const worse = (await a.discipline.myDay()).discipline;
    expect(worse.overdueTasks).toBe(1);
    expect(worse.score).toBe(95); // 35 + 0.25×80 + 10 + 30

    const team = await b.discipline.team();
    expect(team.map((t) => t.name)).toContain('Anna Obchodní');
    expect(await err(b.discipline.saveSettings({ overdueBlockThreshold: 1, defaultTargets: { calls: 1, meetings: 1, offers: 1 } }))).toContain('FORBIDDEN');
  });
});

describe('předání zákazníka i s historií', () => {
  it('otevřené obchody a úkoly přejdou na nového vlastníka', async () => {
    const { a, b, companyId, boris } = await setup();
    const { id } = await a.pipeline.create({ companyId, title: 'Obchod', nextStep: NEXT });
    await a.customers.transfer({ id: companyId, ownerId: boris.user.id });
    const d = await b.pipeline.get({ id });
    expect(d.ownerName).toBe('Boris Kolega');
    expect(d.tasks[0]?.assigneeName).toBe('Boris Kolega');
    expect((await b.discipline.myDay()).upcoming.map((t) => t.title)).toContain('Zavolat jednateli');
    expect(await err(a.pipeline.get({ id }))).toContain('FORBIDDEN');
  });
});
