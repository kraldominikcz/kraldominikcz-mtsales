import { describe, expect, it } from 'vitest';
import { AresClient, mapAresCompany, RegistryUnavailableError, type AresBasic, type AresRes, type AresVr } from './ares';

// Smyšlená data ve struktuře ARES (žádné skutečné osoby).
const basic: AresBasic = {
  ico: '12345678',
  obchodniJmeno: 'Ukázka   Telco s.r.o.',
  sidlo: {
    textovaAdresa: 'Dlouhá 12/3, Staré Město, 11000 Praha 1',
    nazevUlice: 'Dlouhá',
    cisloDomovni: 12,
    cisloOrientacni: 3,
    nazevObce: 'Praha',
    psc: 11000,
    nazevKraje: 'Hlavní město Praha',
    kodAdresnihoMista: 999001,
  },
  pravniForma: '112',
  dic: 'CZ12345678',
  datumVzniku: '2015-01-02',
  czNace2008: ['00'],
  seznamRegistraci: { stavZdrojeRes: 'AKTIVNI', stavZdrojeVr: 'AKTIVNI' },
};
const res: AresRes = {
  zaznamy: [{ primarniZaznam: true, czNace: ['61', '00', '62'], czNacePrevazujici: '61', statistickeUdaje: { kategoriePoctuPracovniku: '230' } }],
};
const vr: AresVr = {
  zaznamy: [
    {
      primarniZaznam: true,
      statutarniOrgany: [
        {
          nazevOrganu: 'Statutární orgán',
          clenoveOrganu: [
            { fyzickaOsoba: { jmeno: 'JAN', prijmeni: 'UKÁZKOVÝ', datumNarozeni: '1980-01-01' }, clenstvi: { funkce: { nazev: 'jednatel', vznikFunkce: '2015-01-02' } } },
            { fyzickaOsoba: { jmeno: 'PETR', prijmeni: 'BÝVALÝ', datumNarozeni: '1970-01-01' }, datumVymazu: '2020-01-01' },
          ],
        },
      ],
      spolecnici: [
        {
          spolecnik: [
            { osoba: { fyzickaOsoba: { jmeno: 'JANA', prijmeni: 'NOVÁ-SMITH', datumNarozeni: '1985-05-05' } } },
            { osoba: { pravnickaOsoba: { ico: '87654321', obchodniJmeno: 'Mateřská Holding a.s.' } } },
            { osoba: { pravnickaOsoba: { ico: '11111111', obchodniJmeno: 'Vymazaná a.s.' } }, datumVymazu: '2019-01-01' },
          ],
        },
      ],
      insolvence: [{ datumVymazu: '2018-01-01' }],
    },
  ],
};

describe('mapAresCompany', () => {
  const c = mapAresCompany(basic, res, vr);

  it('základní údaje, adresa a číselníky', () => {
    expect(c.name).toBe('Ukázka Telco s.r.o.');
    expect(c.legalForm).toBe('Společnost s ručením omezeným');
    expect(c.address.street).toBe('Dlouhá 12/3');
    expect(c.address.postalCode).toBe('110 00');
    expect(c.address.addressPointCode).toBe(999001);
    expect(c.employeeCategory).toBe('25 - 49 zaměstnanců');
    expect(c.primaryNace).toBe('61');
    expect(c.naceCodes).toEqual(['61', '62']);
  });

  it('jen aktuální osoby, jména s velkým počátečním písmenem', () => {
    expect(c.persons.map((p) => `${p.firstName} ${p.lastName} (${p.role})`)).toEqual([
      'Jan Ukázkový (jednatel)',
      'Jana Nová-Smith (společník)',
    ]);
  });

  it('firemní společníci (skupina firem) bez vymazaných', () => {
    expect(c.corporateShareholders).toEqual([{ ico: '87654321', name: 'Mateřská Holding a.s.' }]);
  });

  it('vymazaná insolvence se nepočítá', () => {
    expect(c.inInsolvency).toBe(false);
  });

  it('obor „00“ (neuveden) se ignoruje i jako převažující', () => {
    const c00 = mapAresCompany(basic, { zaznamy: [{ primarniZaznam: true, czNace: ['00'], czNacePrevazujici: '00' }] }, null);
    expect(c00.primaryNace).toBeNull();
    expect(c00.naceCodes).toEqual([]);
  });

  it('bez RES a VR jen základ', () => {
    const only = mapAresCompany({ ...basic, czNace2008: ['00', '47'] }, null, null);
    expect(only.persons).toEqual([]);
    expect(only.naceCodes).toEqual(['47']);
    expect(only.employeeCategory).toBeNull();
  });
});

describe('AresClient', () => {
  const fakeFetch = (routes: Record<string, unknown>, status = 200): typeof fetch =>
    (async (input: string | URL | Request) => {
      const url = String(input);
      const key = Object.keys(routes).find((k) => url.endsWith(k));
      if (!key) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(routes[key]), { status });
    }) as typeof fetch;

  it('stáhne základ, RES i VR a sloučí je', async () => {
    const client = new AresClient({
      fetch: fakeFetch({
        '/ekonomicke-subjekty/12345678': basic,
        '/ekonomicke-subjekty-res/12345678': res,
        '/ekonomicke-subjekty-vr/12345678': vr,
      }),
    });
    const c = await client.getByIco('12345678');
    expect(c?.persons).toHaveLength(2);
    expect(c?.employeeCategoryCode).toBe('230');
  });

  it('neexistující IČO → null', async () => {
    const client = new AresClient({ fetch: fakeFetch({}) });
    expect(await client.getByIco('12345678')).toBeNull();
  });

  it('výpadek ARES → srozumitelná chyba', async () => {
    const client = new AresClient({
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    await expect(client.getByIco('12345678')).rejects.toBeInstanceOf(RegistryUnavailableError);
  });
});
