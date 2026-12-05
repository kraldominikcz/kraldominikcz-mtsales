import { RegistryUnavailableError, type CompanyRegistry, type RegistryCompany } from '@mtsales/integrations';

/** Smyšlené firmy pro testy (platná IČO, žádné skutečné osoby). */
const base = (over: Partial<RegistryCompany> & Pick<RegistryCompany, 'ico' | 'name'>): RegistryCompany => ({
  dic: null,
  legalFormCode: '112',
  legalForm: 'Společnost s ručením omezeným',
  address: {
    text: 'Dlouhá 1, 11000 Praha 1',
    street: 'Dlouhá 1',
    city: 'Praha',
    postalCode: '110 00',
    region: 'Hlavní město Praha',
    district: null,
    addressPointCode: null,
  },
  naceCodes: [],
  primaryNace: null,
  employeeCategoryCode: null,
  employeeCategory: null,
  foundedOn: '2015-01-01',
  dissolvedOn: null,
  inInsolvency: false,
  persons: [],
  corporateShareholders: [],
  ...over,
});

export const FAKE_COMPANIES: Record<string, RegistryCompany> = {
  '12345679': base({
    ico: '12345679',
    name: 'Ukázka Telco s.r.o.',
    address: { ...base({ ico: '', name: '' }).address, text: 'Dlouhá 1, 11000 Praha 1', addressPointCode: 999001 },
    naceCodes: ['61', '62'],
    primaryNace: '61',
    employeeCategoryCode: '230',
    employeeCategory: '25 - 49 zaměstnanců',
    persons: [{ firstName: 'Jan', lastName: 'Ukázkový', birthDate: '1980-01-01', role: 'jednatel', since: '2015-01-01' }],
    corporateShareholders: [{ ico: '87654326', name: 'Mateřská Holding a.s.' }],
  }),
  '87654326': base({
    ico: '87654326',
    name: 'Mateřská Holding a.s.',
    legalFormCode: '121',
    legalForm: 'Akciová společnost',
    address: { ...base({ ico: '', name: '' }).address, text: 'Krátká 2, 60200 Brno', city: 'Brno', region: 'Jihomoravský kraj', addressPointCode: 999002 },
    persons: [{ firstName: 'Jan', lastName: 'Ukázkový', birthDate: '1980-01-01', role: 'předseda představenstva', since: '2016-01-01' }],
  }),
  '11223341': base({
    ico: '11223341',
    name: 'Soused Stejná Adresa s.r.o.',
    address: { ...base({ ico: '', name: '' }).address, text: 'Dlouhá 1, 11000 Praha 1', addressPointCode: 999001 },
    naceCodes: ['61200'],
    primaryNace: '61200',
    // Stejné jméno, jiné datum narození → NENÍ to stejná osoba.
    persons: [{ firstName: 'Jan', lastName: 'Ukázkový', birthDate: '1990-12-31', role: 'jednatel', since: '2020-01-01' }],
  }),
  '55667783': base({
    ico: '55667783',
    name: 'Dceřiná Firma s.r.o.',
    address: { ...base({ ico: '', name: '' }).address, text: 'Nová 3, 70200 Ostrava', city: 'Ostrava', region: 'Moravskoslezský kraj', addressPointCode: 999003 },
    corporateShareholders: [{ ico: '87654326', name: 'Mateřská Holding a.s.' }],
  }),
};

export class FakeRegistry implements CompanyRegistry {
  down = false;
  calls = 0;
  async getByIco(ico: string) {
    this.calls++;
    if (this.down) throw new RegistryUnavailableError();
    return FAKE_COMPANIES[ico] ?? null;
  }
  async search(query: string) {
    if (this.down) throw new RegistryUnavailableError();
    const q = query.toLowerCase();
    return Object.values(FAKE_COMPANIES)
      .filter((c) => c.name.toLowerCase().includes(q))
      .map((c) => ({ ico: c.ico, name: c.name, address: c.address.text, legalForm: c.legalForm }));
  }
}
