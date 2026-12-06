import { TRPCError } from '@trpc/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cs } from '@mtsales/shared';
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

const MIN = 60_000;
const DAY = 86_400_000;
// Hodiny harnessu: pondělí 23. 11. 2026 9:00 (Praha).
const sub = (n: number) => ({ endpoint: `https://push.example.test/${n}`, keys: { p256dh: `p256dh-key-${n}`, auth: `auth-secret-${n}` }, label: `Zařízení ${n}` });

async function setup() {
  const mgr = await h.onboardUser({ name: 'Marta Manažerka', email: 'marta@example.test', roles: ['manager', 'sales'] });
  const anna = await h.onboardUser({ name: 'Anna Obchodní', email: 'anna@example.test', roles: ['sales'] });
  const boris = await h.onboardUser({ name: 'Boris Kolega', email: 'boris@example.test', roles: ['sales'] });
  await h.services.users.update({ id: anna.user.id, supervisorId: mgr.user.id }, mgr.user.id);
  const a = await h.caller({ accessToken: anna.session.accessToken });
  const b = await h.caller({ accessToken: boris.session.accessToken });
  const m = await h.caller({ accessToken: mgr.session.accessToken });
  const { id: companyId } = await a.customers.create({ ico: '12345679' });
  return { mgr, anna, boris, a, b, m, companyId };
}

/** Všechen push a e-mail obsahuje jen obecný text – žádný název firmy ani jméno (ARCHITECTURE 6). */
function expectNoPiiInPush() {
  for (const { message } of h.push.sent) {
    expect(`${message.title} ${message.body}`).not.toMatch(/Ukázka|Anna|Boris|Marta/);
  }
}

describe('zařízení a nastavení upozornění', () => {
  it('odběr push, zkušební upozornění, zrušený odběr se smaže', async () => {
    const { a, b } = await setup();
    const s0 = await a.notifications.setup();
    expect(s0.vapidPublicKey).toBe('BTestPublicKey');
    expect(s0.emailConfigured).toBe(true);
    expect(s0.prefs).toEqual({ push: true, email: true, morningDigest: true, eveningDigest: true });

    const s1 = await a.notifications.subscribe(sub(1));
    expect(s1.devices.map((d) => d.label)).toEqual(['Zařízení 1']);
    // cizí zařízení nejde odebrat
    await b.notifications.removeDevice({ id: s1.devices[0]!.id });
    expect((await a.notifications.setup()).devices).toHaveLength(1);

    expect(await a.notifications.sendTest()).toEqual({ delivered: 1 });
    expect(h.push.sent[0]!.message.body).toBe(cs.notifications.testBody);

    h.push.gone.add(sub(1).endpoint);
    expect(await a.notifications.sendTest()).toEqual({ delivered: 0 });
    expect((await a.notifications.setup()).devices).toHaveLength(0);
  });

  it('o víkendu jen v aplikaci, bez push a e-mailu; vypnutý push se neposílá', async () => {
    const { a, anna } = await setup();
    await a.notifications.subscribe(sub(1));
    h.clock.advance(5 * DAY); // sobota
    await h.services.notifications.notify(anna.user.id, { kind: 'info', title: 'Test', body: 'Víkend', url: '/', push: { title: 'T', body: 'B' }, email: true });
    expect(await a.notifications.unreadCount()).toBe(1);
    expect(h.push.sent).toHaveLength(0);
    expect(h.mail.sent).toHaveLength(0);

    h.clock.advance(2 * DAY); // pondělí
    await a.notifications.savePrefs({ push: false, email: true, morningDigest: true, eveningDigest: true });
    await h.services.notifications.notify(anna.user.id, { kind: 'info', title: 'Test', body: 'Pondělí', url: '/', push: { title: 'T', body: 'B' }, email: true });
    expect(h.push.sent).toHaveLength(0);
    expect(h.mail.sent.map((x) => x.to)).toEqual(['anna@example.test']);

    const list = await a.notifications.list();
    expect(list.map((n) => n.body)).toEqual(['Pondělí', 'Víkend']);
    await a.notifications.markRead({ ids: [list[0]!.id] });
    expect(await a.notifications.unreadCount()).toBe(1);
    await a.notifications.markRead({});
    expect(await a.notifications.unreadCount()).toBe(0);
  });

  it('deaktivovaný uživatel nedostane push ani e-mail', async () => {
    const { a, anna, mgr } = await setup();
    await a.notifications.subscribe(sub(1));
    await h.services.users.update({ id: anna.user.id, isActive: false }, mgr.user.id);
    await h.services.notifications.notify(anna.user.id, { kind: 'info', title: 'Test', body: 'X', url: '/', push: { title: 'T', body: 'B' }, email: true });
    expect(h.push.sent).toHaveLength(0);
    expect(h.mail.sent).toHaveLength(0);
  });
});

describe('volání a nezapsané hovory', () => {
  it('klik na číslo → po 15 min připomínka → zápis hovoru propojí pokus; skóre klesne a vrátí se', async () => {
    const { a, b, companyId } = await setup();
    await a.notifications.subscribe(sub(1));
    const { id } = await a.calls.start({ companyId, phone: '777 123 456' });
    expect((await a.calls.pending()).map((c) => c.phone)).toEqual(['+420777123456']);
    // čerstvý hovor ještě není „nezapsaný“
    expect((await a.discipline.myDay()).unloggedCalls).toHaveLength(0);
    expect(await h.services.calls.remindUnlogged(h.clock.now())).toBe(0);

    h.clock.advance(16 * MIN);
    expect(await h.services.calls.remindUnlogged(h.clock.now())).toBe(1);
    expect(await h.services.calls.remindUnlogged(h.clock.now())).toBe(0); // jen jednou
    expect(h.push.sent).toHaveLength(1);
    expectNoPiiInPush();
    expect(h.mail.sent).toHaveLength(1);
    const [n] = await a.notifications.list();
    expect(n!.kind).toBe('call_unlogged');
    expect(n!.url).toBe(`/?zapsat=${id}`);
    expect(n!.body).toContain('Ukázka Telco');

    const day = await a.discipline.myDay();
    expect(day.unloggedCalls.map((c) => c.id)).toEqual([id]);
    expect(day.discipline.unloggedCalls).toBe(1);
    expect(day.discipline.parts.calls).toBe(75);

    // cizí obchodník pokus nezapíše; schůzka se k hovoru propojit nedá
    expect(await err(b.calls.dismiss({ id }))).toContain('NOT_FOUND');
    expect(await err(a.activities.create({ type: 'meeting', companyId, callAttemptId: id }))).toContain('BAD_REQUEST');

    expect(await a.notifications.unreadCount()).toBe(1);
    await a.activities.create({ type: 'call', companyId, outcome: 'reached', durationMin: 4, callAttemptId: id });
    expect(await a.calls.pending()).toHaveLength(0);
    expect(await a.notifications.unreadCount()).toBe(0); // připomínka zhasne
    const after = await a.discipline.myDay();
    expect(after.unloggedCalls).toHaveLength(0);
    expect(after.discipline.parts.calls).toBe(100);
    // podruhé už nejde
    expect(await err(a.activities.create({ type: 'call', companyId, outcome: 'reached', callAttemptId: id }))).toContain('BAD_REQUEST');
  });

  it('omylem kliknuté číslo jde zahodit; hovor jen u vlastní firmy', async () => {
    const { a, b, companyId } = await setup();
    expect(await err(b.calls.start({ companyId, phone: '777 123 456' }))).toContain('FORBIDDEN');
    const { id } = await a.calls.start({ companyId, phone: '777 123 456' });
    await a.calls.dismiss({ id });
    h.clock.advance(20 * MIN);
    expect(await a.calls.pending()).toHaveLength(0);
    expect(await h.services.calls.remindUnlogged(h.clock.now())).toBe(0);
  });
});

describe('eskalace a připomínky úkolů', () => {
  it('úkol 2 pracovní dny po termínu → nadřízenému, jednou; bez nadřízeného ostatním manažerům', async () => {
    const { a, b, m, mgr, companyId } = await setup();
    await m.notifications.subscribe(sub(9));
    await a.tasks.create({ title: 'Poslat nabídku', dueDate: '2026-11-23', companyId });
    await b.tasks.create({ title: 'Zavolat zpět', dueDate: '2026-11-23' });

    h.clock.advance(DAY); // úterý – 1 pracovní den
    expect(await h.services.taskAlerts.runEscalations(h.clock.now())).toBe(0);
    h.clock.advance(DAY); // středa – 2 pracovní dny
    expect(await h.services.taskAlerts.runEscalations(h.clock.now())).toBe(2);
    expect(await h.services.taskAlerts.runEscalations(h.clock.now())).toBe(0);

    const list = await m.notifications.list();
    expect(list.map((n) => n.kind)).toEqual(['escalation', 'escalation']);
    expect(list.map((n) => n.body).join(' ')).toContain('Anna Obchodní');
    expect(h.mail.sent.every((x) => x.to === 'marta@example.test')).toBe(true);
    expectNoPiiInPush();

    // manažerův ranní přehled ukáže eskalované úkoly
    const digest = await h.services.digests.build({ id: mgr.user.id, name: 'Marta Manažerka', isManager: true }, 'morning', h.clock.now());
    // Boris nemá nadřízeného → jeho eskalace jde také Martě (jediné manažerce)
    expect(digest.escalations?.map((e) => e.title).sort()).toEqual(['Poslat nabídku', 'Zavolat zpět']);
  });

  it('úkol s časem: připomínka 15 minut předem', async () => {
    const { a, anna } = await setup();
    await a.notifications.subscribe(sub(1));
    await a.tasks.create({ title: 'Schůzka u klienta', dueDate: '2026-11-23', dueTime: '10:00' });
    expect(await h.services.taskAlerts.runTaskReminders(h.clock.now())).toBe(0); // 9:00
    h.clock.advance(46 * MIN); // 9:46
    expect(await h.services.taskAlerts.runTaskReminders(h.clock.now())).toBe(1);
    expect(await h.services.taskAlerts.runTaskReminders(h.clock.now())).toBe(0);
    const [n] = await h.services.notifications.list({ id: anna.user.id } as never);
    expect(n!.title).toBe('V 10:00: Schůzka u klienta');
    expectNoPiiInPush();
  });
});

describe('ranní a večerní přehled', () => {
  it('ranní: úkoly na dnes, týdenní souhrn v pondělí, manažer vidí tým; každému jen jednou', async () => {
    const { a, m, companyId } = await setup();
    await a.notifications.subscribe(sub(1));
    await a.tasks.create({ title: 'Poslat nabídku', dueDate: '2026-11-23', companyId });

    expect(await h.services.digests.run('morning', h.clock.now())).toBe(3);
    expect(await h.services.digests.run('morning', h.clock.now())).toBe(0);

    const [n] = await a.notifications.list();
    expect(n!.kind).toBe('digest');
    const digest = await a.notifications.digest({ id: n!.url!.split('/').pop()! });
    expect(n!.body).toBe(`1 úkol na dnes, skóre ${digest.payload.score}`);
    expect(digest.payload.todayTasks.map((t) => t.title)).toEqual(['Poslat nabídku']);
    expect(digest.payload.team).toBeNull();
    expect(digest.payload.lastWeek?.from).toBe('2026-11-16'); // pondělí = souhrn minulého týdne
    // cizí přehled nejde otevřít
    expect(await err(m.notifications.digest({ id: digest.id }))).toContain('NOT_FOUND');

    const mine = await m.notifications.list();
    const md = await m.notifications.digest({ id: mine[0]!.url!.split('/').pop()! });
    expect(md.payload.team?.map((r) => r.name).sort()).toEqual(['Anna Obchodní', 'Boris Kolega', 'Marta Manažerka']);

    const annaMail = h.mail.sent.find((x) => x.to === 'anna@example.test')!;
    expect(annaMail.subject).toContain('Ranní přehled 23. 11. 2026');
    expect(annaMail.html).toContain('Poslat nabídku');
    expect(annaMail.html).toContain('http://localhost:5173/prehled/');
    expectNoPiiInPush();
  });

  it('večerní: dnešní aktivity a nezapsané hovory; vypnutý přehled jen ve zvonku, bez push a e-mailu', async () => {
    const { a, b, companyId } = await setup();
    await b.notifications.subscribe(sub(2));
    await b.notifications.savePrefs({ push: true, email: true, morningDigest: true, eveningDigest: false });
    await a.activities.create({ type: 'call', companyId, outcome: 'reached', durationMin: 3 });
    await a.calls.start({ companyId, phone: '777 123 456' });
    h.clock.advance(8 * 3_600_000); // 17:00
    expect(await h.services.digests.run('evening', h.clock.now())).toBe(3);
    const [n] = await a.notifications.list();
    const d = await a.notifications.digest({ id: n!.url!.split('/').pop()! });
    expect(n!.body).toBe(`dnes 1 hovor, 0 schůzek, 1 nezapsaných, skóre ${d.payload.score}`);
    expect(d.payload.today.calls).toBe(1);
    expect(d.payload.unloggedCalls.map((c) => c.companyName)).toEqual(['Ukázka Telco s.r.o.']);
    expect((await b.notifications.list()).map((x) => x.kind)).toEqual(['digest']);
    expect(h.push.sent.filter((x) => x.target.endpoint === sub(2).endpoint)).toHaveLength(0);
    expect(h.mail.sent.filter((x) => x.to === 'boris@example.test')).toHaveLength(0);
  });
});

describe('plánovač', () => {
  it('každou úlohu spustí jednou za termín; o víkendu nic', async () => {
    await setup();
    // pondělí 9:00
    expect((await h.scheduler.tick(h.clock.now())).sort()).toEqual(['digest-morning', 'escalations', 'reminders']);
    expect(await h.scheduler.tick(h.clock.now())).toEqual([]);
    h.clock.advance(5 * MIN);
    expect(await h.scheduler.tick(h.clock.now())).toEqual(['reminders']);
    h.clock.advance(8 * 3_600_000 - 5 * MIN); // 17:00
    expect((await h.scheduler.tick(h.clock.now())).sort()).toEqual(['digest-evening', 'discipline-snapshot', 'reminders']);
    h.clock.advance(5 * DAY - 8 * 3_600_000); // sobota 9:00
    expect(await h.scheduler.tick(h.clock.now())).toEqual([]);
  });

  it('chyba úlohy nezastaví ostatní a zapíše se', async () => {
    await setup();
    h.scheduler.jobs.unshift({ name: 'broken', schedule: { kind: 'interval', everyMinutes: 5, workingDaysOnly: false }, run: async () => { throw new Error('boom'); } });
    expect(await h.scheduler.tick(h.clock.now())).toContain('digest-morning');
    const row = await h.db.query.jobRuns.findFirst({ where: (t, { eq }) => eq(t.job, 'broken') });
    expect(row?.error).toBe('boom');
  });
});
