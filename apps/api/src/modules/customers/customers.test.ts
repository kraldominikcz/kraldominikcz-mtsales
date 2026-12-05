import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditEvents, companyPersons } from '@mtsales/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(async () => {
  await h.close();
});

const code = (p: Promise<unknown>) =>
  p.then(
    () => 'OK',
    (e: unknown) => (e instanceof TRPCError ? e.code : String(e)),
  );

async function team() {
  const anna = await h.onboardUser({ name: 'Anna Obchodní', roles: ['sales'] });
  const boris = await h.onboardUser({ name: 'Boris Kolega', roles: ['sales'] });
  const mgr = await h.onboardUser({ name: 'Marta Manažerka', roles: ['manager', 'sales'] });
  const bo = await h.onboardUser({ name: 'Bára Backoffice', roles: ['backoffice'] });
  return {
    anna: { ...anna, api: await h.caller({ accessToken: anna.session.accessToken }) },
    boris: { ...boris, api: await h.caller({ accessToken: boris.session.accessToken }) },
    mgr: { ...mgr, api: await h.caller({ accessToken: mgr.session.accessToken }) },
    bo: { ...bo, api: await h.caller({ accessToken: bo.session.accessToken }) },
  };
}

describe('založení firmy z ARES', () => {
  it('IČO → údaje z ARES, osoby bez data narození, vlastník = zakladatel', async () => {
    const { anna } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    const d = await anna.api.customers.get({ id });
    expect(d.name).toBe('Ukázka Telco s.r.o.');
    expect(d.ownerName).toBe('Anna Obchodní');
    expect(d.employeeCategory).toBe('25 - 49 zaměstnanců');
    expect(d.primaryNaceName).toBe('Telekomunikační činnosti');
    expect(d.persons).toEqual([{ firstName: 'Jan', lastName: 'Ukázkový', role: 'jednatel', since: '2015-01-01' }]);
    expect(d.shareholders).toEqual([{ ico: '87654326', name: 'Mateřská Holding a.s.' }]);
    // datum narození se nikde neukládá – jen otisk
    const [p] = await h.db.select().from(companyPersons);
    expect(JSON.stringify(p)).not.toContain('1980');
    expect(p?.personKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it('jedna firma = jedno IČO: druhý obchodník dostane informaci, kdo ji má', async () => {
    const { anna, boris } = await team();
    await anna.api.customers.create({ ico: '12345679' });
    const err = await boris.api.customers.create({ ico: '12345679' }).catch((e: unknown) => e);
    expect((err as TRPCError).code).toBe('CONFLICT');
    expect((err as TRPCError).message).toContain('Anna Obchodní');

    const lookup = await boris.api.customers.lookupIco({ ico: '12345679' });
    expect(lookup.existing?.ownerName).toBe('Anna Obchodní');
  });

  it('neplatné IČO odmítne už validace, neexistující IČO → NOT_FOUND', async () => {
    const { anna } = await team();
    expect(await code(anna.api.customers.create({ ico: '12345678' }))).toBe('BAD_REQUEST');
    expect(await code(anna.api.customers.create({ ico: '99887762' }))).toBe('NOT_FOUND');
  });

  it('výpadek ARES → srozumitelná chyba, nic se neuloží', async () => {
    const { anna } = await team();
    h.registry.down = true;
    expect(await code(anna.api.customers.create({ ico: '12345679' }))).toBe('SERVICE_UNAVAILABLE');
    expect(await anna.api.customers.list({ scope: 'all' })).toHaveLength(0);
  });

  it('firma bez IČO jde založit ručně', async () => {
    const { anna } = await team();
    const { id } = await anna.api.customers.create({ name: 'Zahraniční Firma GmbH' });
    expect((await anna.api.customers.get({ id })).ico).toBeNull();
  });

  it('backoffice firmy nezakládá', async () => {
    const { bo } = await team();
    expect(await code(bo.api.customers.create({ ico: '12345679' }))).toBe('FORBIDDEN');
  });

  it('obchodník nemůže založit firmu kolegovi, manažer ano', async () => {
    const { anna, boris, mgr } = await team();
    expect(await code(anna.api.customers.create({ ico: '12345679', ownerId: boris.user.id }))).toBe('FORBIDDEN');
    const { id } = await mgr.api.customers.create({ ico: '12345679', ownerId: boris.user.id });
    expect((await mgr.api.customers.get({ id })).ownerName).toBe('Boris Kolega');
  });
});

describe('viditelnost a úpravy (SPEC 5.1)', () => {
  it('kolega vidí kartu, kontakty i služby s cenami, ale ne interní poznámku a nic neupraví', async () => {
    const { anna, boris } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    await anna.api.customers.update({ id, internalNote: 'Tajná poznámka k vyjednávání' });
    await anna.api.customers.createContact({ companyId: id, lastName: 'Kontaktní', phone: '777 123 456' });
    await anna.api.services.create({ companyId: id, type: 'mobile', operator: 'o2', monthlyPrice: 39900, phoneNumber: '777111222' });

    const asBoris = await boris.api.customers.get({ id });
    expect(asBoris.canEdit).toBe(false);
    expect(asBoris.internalNote).toBeNull();
    expect(asBoris.contacts[0]?.phone).toBe('+420777123456');
    expect(asBoris.services[0]?.monthlyPrice).toBe(39900);

    expect(await code(boris.api.customers.update({ id, website: 'x.cz' }))).toBe('FORBIDDEN');
    expect(await code(boris.api.customers.createContact({ companyId: id, lastName: 'X' }))).toBe('FORBIDDEN');
    expect(await code(boris.api.services.create({ companyId: id, type: 'mobile', operator: 'vodafone' }))).toBe('FORBIDDEN');

    const asAnna = await anna.api.customers.get({ id });
    expect(asAnna.canEdit).toBe(true);
    expect(asAnna.internalNote).toBe('Tajná poznámka k vyjednávání');
  });

  it('manažer vidí interní poznámku a smí upravovat cizí firmu', async () => {
    const { anna, mgr } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    await anna.api.customers.update({ id, internalNote: 'Poznámka' });
    const asMgr = await mgr.api.customers.get({ id });
    expect(asMgr.internalNote).toBe('Poznámka');
    expect(await code(mgr.api.customers.update({ id, website: 'firma.cz' }))).toBe('OK');
  });

  it('zobrazení detailu se zapíše do audit logu', async () => {
    const { anna, boris } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    await boris.api.customers.get({ id });
    const views = await h.db.select().from(auditEvents).where(eq(auditEvents.action, 'company.view'));
    expect(views.map((v) => v.actorUserId)).toContain(boris.user.id);
  });

  it('seznam: moji / všichni, hledání bez diakritiky, souhrn služeb', async () => {
    const { anna, boris } = await team();
    const a = await anna.api.customers.create({ ico: '12345679' });
    await boris.api.customers.create({ ico: '87654326' });
    await anna.api.services.create({ companyId: a.id, type: 'mobile', operator: 'o2', monthlyPrice: 10000, commitmentEnd: '2027-03-01' });
    await anna.api.services.create({ companyId: a.id, type: 'mobile', operator: 'o2', monthlyPrice: 20000, commitmentEnd: '2027-01-15' });
    await anna.api.services.create({ companyId: a.id, type: 'internet', operator: 'other', monthlyPrice: 50000 });

    expect((await anna.api.customers.list({ scope: 'mine' })).map((c) => c.name)).toEqual(['Ukázka Telco s.r.o.']);
    expect(await anna.api.customers.list({ scope: 'all' })).toHaveLength(2);
    const [hit] = await anna.api.customers.list({ scope: 'all', query: 'materska' });
    expect(hit?.name).toBe('Mateřská Holding a.s.');
    expect(hit?.ownerName).toBe('Boris Kolega');

    const [mine] = await anna.api.customers.list({ scope: 'mine' });
    expect(mine?.mobileCount).toBe(2);
    expect(mine?.monthlyTotal).toBe(80000);
    expect(mine?.nextCommitmentEnd).toBe('2027-01-15');
  });
});

describe('propojení firem', () => {
  it('stejná osoba (i u kolegy), stejná adresa, skupina firem; stejné jméno s jiným datem narození NENÍ propojení', async () => {
    const { anna, boris } = await team();
    const telco = await anna.api.customers.create({ ico: '12345679' });
    await boris.api.customers.create({ ico: '87654326' }); // mateřská, stejný jednatel
    await boris.api.customers.create({ ico: '11223341' }); // stejná adresa, jmenovec
    await anna.api.customers.create({ ico: '55667783' }); // sesterská (stejný společník)

    const related = (await anna.api.customers.get({ id: telco.id })).related;
    const by = (type: string) => related.filter((r) => r.type === type).map((r) => `${r.name} | ${r.detail} | ${r.ownerName}`);

    expect(by('person')).toEqual(['Mateřská Holding a.s. | Jan Ukázkový (předseda představenstva) | Boris Kolega']);
    expect(by('address')).toEqual(['Soused Stejná Adresa s.r.o. | Dlouhá 1, 11000 Praha 1 | Boris Kolega']);
    expect(by('group').sort()).toEqual([
      'Dceřiná Firma s.r.o. | Společný společník: Mateřská Holding a.s. | Anna Obchodní',
      'Mateřská Holding a.s. | Společník této firmy | Boris Kolega',
    ]);
    expect(by('industry')).toEqual(['Soused Stejná Adresa s.r.o. | Praha | Boris Kolega']);
  });

  it('stejná firemní e-mailová doména u kontaktů (freemaily se ignorují)', async () => {
    const { anna, boris } = await team();
    const a = await anna.api.customers.create({ name: 'Firma A' });
    const b = await boris.api.customers.create({ name: 'Firma B' });
    const c = await boris.api.customers.create({ name: 'Firma C' });
    await anna.api.customers.createContact({ companyId: a.id, lastName: 'Aa', email: 'a@skupina.cz' });
    await boris.api.customers.createContact({ companyId: b.id, lastName: 'Bb', email: 'B@Skupina.cz' });
    await anna.api.customers.createContact({ companyId: a.id, lastName: 'Gm', email: 'x@gmail.com' });
    await boris.api.customers.createContact({ companyId: c.id, lastName: 'Gm2', email: 'y@gmail.com' });

    const related = (await anna.api.customers.get({ id: a.id })).related;
    expect(related.map((r) => `${r.type}:${r.name}:${r.detail}`)).toEqual(['emailDomain:Firma B:skupina.cz']);
  });
});

describe('předání a aktualizace', () => {
  it('vlastník předá firmu kolegovi; kolega cizí firmu „nepřebere“', async () => {
    const { anna, boris } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    expect(await code(boris.api.customers.transfer({ id, ownerId: boris.user.id }))).toBe('FORBIDDEN');
    await anna.api.customers.transfer({ id, ownerId: boris.user.id });
    const d = await boris.api.customers.get({ id });
    expect(d.ownerName).toBe('Boris Kolega');
    expect(d.canEdit).toBe(true);
  });

  it('předat lze jen aktivnímu obchodníkovi/manažerovi', async () => {
    const { anna, bo } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    expect(await code(anna.api.customers.transfer({ id, ownerId: bo.user.id }))).toBe('BAD_REQUEST');
  });

  it('aktualizace z ARES přepíše rejstříkové údaje, ale ne ručně zadané kontakty', async () => {
    const { anna } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    await anna.api.customers.update({ id, website: 'ukazka.cz', phone: '+420 600 100 200' });
    await anna.api.customers.refresh({ id });
    const d = await anna.api.customers.get({ id });
    expect(d.website).toBe('ukazka.cz');
    expect(d.phone).toBe('+420600100200');
    expect(d.persons).toHaveLength(1);
  });

  it('jen manažer smí firmu smazat (smažou se i kontakty a služby)', async () => {
    const { anna, mgr } = await team();
    const { id } = await anna.api.customers.create({ ico: '12345679' });
    await anna.api.services.create({ companyId: id, type: 'tv', operator: 'vodafone' });
    expect(await code(anna.api.customers.remove({ id }))).toBe('FORBIDDEN');
    expect(await code(mgr.api.customers.remove({ id }))).toBe('OK');
    expect(await code(mgr.api.customers.get({ id }))).toBe('NOT_FOUND');
  });
});

describe('kontakty a služby', () => {
  it('hlavní kontakt je jen jeden; neplatný telefon neprojde', async () => {
    const { anna } = await team();
    const { id } = await anna.api.customers.create({ name: 'Firma' });
    await anna.api.customers.createContact({ companyId: id, lastName: 'První', isPrimary: true });
    await anna.api.customers.createContact({ companyId: id, lastName: 'Druhý', isPrimary: true });
    const d = await anna.api.customers.get({ id });
    expect(d.contacts.filter((c) => c.isPrimary).map((c) => c.lastName)).toEqual(['Druhý']);
    expect(await code(anna.api.customers.createContact({ companyId: id, lastName: 'X', phone: '12' }))).toBe('BAD_REQUEST');
  });

  it('služba: úprava a smazání, cena v haléřích', async () => {
    const { anna } = await team();
    const { id } = await anna.api.customers.create({ name: 'Firma' });
    const s = await anna.api.services.create({
      companyId: id,
      type: 'mobile',
      operator: 't_mobile',
      phoneNumber: '+420 777 000 111',
      tariff: 'Business Standard',
      monthlyPrice: 26531,
      commitmentEnd: '2027-06-30',
    });
    expect(s.phoneNumber).toBe('+420777000111');
    const u = await anna.api.services.update({ id: s.id, operator: 'vodafone', monthlyPrice: 19900 });
    expect(u.operator).toBe('vodafone');
    expect(u.tariff).toBe('Business Standard');
    await anna.api.services.remove({ id: s.id });
    expect((await anna.api.customers.get({ id })).services).toHaveLength(0);
  });
});
