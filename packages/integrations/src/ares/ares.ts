import codebooks from './codebooks.json' with { type: 'json' };

/**
 * ARES – Administrativní registr ekonomických subjektů (MF ČR), veřejné REST API v3.
 * Dokumentace: https://ares.gov.cz/stranky/vyvojar-info
 */

// ---------------------------------------------------------------- rozhraní (vyměnitelný adaptér)

export interface RegistryPerson {
  firstName: string;
  lastName: string;
  /** Datum narození slouží jen k rozlišení stejnojmenných osob; v databázi se neukládá (jen otisk). */
  birthDate: string | null;
  /** Např. „jednatel“, „společník“, „prokurista“, „člen představenstva“. */
  role: string;
  since: string | null;
}

export interface RegistryCorporateShareholder {
  ico: string | null;
  name: string;
}

export interface RegistryAddress {
  text: string;
  street: string | null;
  city: string | null;
  postalCode: string | null;
  region: string | null;
  district: string | null;
  /** Kód adresního místa RÚIAN – přesná identifikace budovy (propojení firem na stejné adrese). */
  addressPointCode: number | null;
}

export interface RegistryCompany {
  ico: string;
  name: string;
  dic: string | null;
  legalFormCode: string | null;
  legalForm: string | null;
  address: RegistryAddress;
  naceCodes: string[];
  primaryNace: string | null;
  employeeCategoryCode: string | null;
  employeeCategory: string | null;
  foundedOn: string | null;
  dissolvedOn: string | null;
  inInsolvency: boolean;
  persons: RegistryPerson[];
  corporateShareholders: RegistryCorporateShareholder[];
}

export interface RegistrySearchHit {
  ico: string;
  name: string;
  address: string | null;
  legalForm: string | null;
}

export interface CompanyRegistry {
  getByIco(ico: string): Promise<RegistryCompany | null>;
  search(query: string, limit?: number): Promise<RegistrySearchHit[]>;
}

export class RegistryUnavailableError extends Error {
  constructor(message = 'ARES je dočasně nedostupný.') {
    super(message);
    this.name = 'RegistryUnavailableError';
  }
}

// ---------------------------------------------------------------- číselníky

const CB = codebooks as unknown as {
  employeeCategory: Record<string, string>;
  legalForm: Record<string, string>;
  nace: Record<string, string>;
};

export const legalFormName = (code: string | null | undefined) => (code ? (CB.legalForm[code] ?? null) : null);
export const employeeCategoryName = (code: string | null | undefined) =>
  code && code !== '000' ? (CB.employeeCategory[code] ?? null) : null;
export const naceName = (code: string | null | undefined) => (code ? (CB.nace[code] ?? null) : null);

// ---------------------------------------------------------------- typy odpovědí ARES (jen používaná pole)

interface AresAddress {
  textovaAdresa?: string;
  nazevUlice?: string;
  cisloDomovni?: number;
  cisloOrientacni?: number;
  cisloOrientacniPismeno?: string;
  nazevObce?: string;
  nazevCastiObce?: string;
  psc?: number;
  nazevKraje?: string;
  nazevOkresu?: string;
  kodAdresnihoMista?: number;
}

export interface AresBasic {
  ico: string;
  obchodniJmeno: string;
  sidlo?: AresAddress;
  pravniForma?: string;
  dic?: string;
  datumVzniku?: string;
  datumZaniku?: string;
  czNace?: string[];
  czNace2008?: string[];
  seznamRegistraci?: Record<string, string>;
}

export interface AresRes {
  zaznamy?: {
    primarniZaznam?: boolean;
    czNace?: string[];
    czNacePrevazujici?: string;
    statistickeUdaje?: { kategoriePoctuPracovniku?: string };
  }[];
}

interface AresVrPerson {
  datumVymazu?: string;
  nazevAngazma?: string;
  clenstvi?: { funkce?: { nazev?: string; vznikFunkce?: string }; clenstvi?: { vznikClenstvi?: string } };
  fyzickaOsoba?: { jmeno?: string; prijmeni?: string; datumNarozeni?: string };
  pravnickaOsoba?: { ico?: string; obchodniJmeno?: string };
  datumZapisu?: string;
}

export interface AresVr {
  zaznamy?: {
    primarniZaznam?: boolean;
    statutarniOrgany?: { datumVymazu?: string; nazevOrganu?: string; clenoveOrganu?: AresVrPerson[] }[];
    ostatniOrgany?: { datumVymazu?: string; nazevOrganu?: string; clenoveOrganu?: AresVrPerson[] }[];
    spolecnici?: {
      datumVymazu?: string;
      spolecnik?: { datumVymazu?: string; datumZapisu?: string; osoba?: AresVrPerson }[];
    }[];
    insolvence?: { datumVymazu?: string }[];
  }[];
}

// ---------------------------------------------------------------- převod na vlastní model

const capitalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());

function mapAddress(a: AresAddress | undefined): RegistryAddress {
  const number = a?.cisloDomovni
    ? `${a.cisloDomovni}${a.cisloOrientacni ? `/${a.cisloOrientacni}${a.cisloOrientacniPismeno ?? ''}` : ''}`
    : '';
  const street = a?.nazevUlice ? `${a.nazevUlice} ${number}`.trim() : number ? `${a?.nazevCastiObce ?? ''} ${number}`.trim() : null;
  return {
    text: a?.textovaAdresa ?? '',
    street: street || null,
    city: a?.nazevObce ?? null,
    postalCode: a?.psc ? String(a.psc).replace(/^(\d{3})(\d{2})$/, '$1 $2') : null,
    region: a?.nazevKraje ?? null,
    district: a?.nazevOkresu ?? null,
    addressPointCode: a?.kodAdresnihoMista ?? null,
  };
}

/** Sloučí údaje ze základního záznamu, RES a veřejného rejstříku. Jen aktuální (nevymazané) osoby. */
export function mapAresCompany(basic: AresBasic, res: AresRes | null, vr: AresVr | null): RegistryCompany {
  const resRecord = res?.zaznamy?.find((z) => z.primarniZaznam) ?? res?.zaznamy?.[0];
  const vrRecord = vr?.zaznamy?.find((z) => z.primarniZaznam) ?? vr?.zaznamy?.[0];

  const naceCodes = [...new Set(resRecord?.czNace ?? basic.czNace ?? basic.czNace2008 ?? [])].filter((c) => c !== '00');
  // „00“ = obor neuveden (živnostenský kód) – nepoužívat.
  const prevailing = resRecord?.czNacePrevazujici;
  const primaryNace = (prevailing && prevailing !== '00' ? prevailing : naceCodes[0]) ?? null;
  const employeeCategoryCode = resRecord?.statistickeUdaje?.kategoriePoctuPracovniku ?? null;

  const persons: RegistryPerson[] = [];
  const corporateShareholders: RegistryCorporateShareholder[] = [];
  const seen = new Set<string>();
  const addPerson = (p: AresVrPerson | undefined, fallbackRole: string) => {
    if (!p || p.datumVymazu) return;
    if (p.fyzickaOsoba?.prijmeni) {
      const person: RegistryPerson = {
        firstName: capitalize(p.fyzickaOsoba.jmeno ?? ''),
        lastName: capitalize(p.fyzickaOsoba.prijmeni),
        birthDate: p.fyzickaOsoba.datumNarozeni ?? null,
        role: (p.clenstvi?.funkce?.nazev ?? p.nazevAngazma ?? fallbackRole).toLowerCase(),
        since: p.clenstvi?.funkce?.vznikFunkce ?? p.datumZapisu ?? null,
      };
      const key = `${person.firstName}|${person.lastName}|${person.birthDate}|${person.role}`;
      if (!seen.has(key)) {
        seen.add(key);
        persons.push(person);
      }
    } else if (p.pravnickaOsoba?.obchodniJmeno && fallbackRole === 'společník') {
      corporateShareholders.push({ ico: p.pravnickaOsoba.ico ?? null, name: p.pravnickaOsoba.obchodniJmeno });
    }
  };
  for (const organ of [...(vrRecord?.statutarniOrgany ?? []), ...(vrRecord?.ostatniOrgany ?? [])]) {
    if (organ.datumVymazu) continue;
    for (const member of organ.clenoveOrganu ?? []) addPerson(member, organ.nazevOrganu ?? 'člen orgánu');
  }
  for (const group of vrRecord?.spolecnici ?? []) {
    if (group.datumVymazu) continue;
    for (const s of group.spolecnik ?? []) {
      if (s.datumVymazu) continue;
      addPerson(s.osoba ? { ...s.osoba, datumVymazu: s.osoba.datumVymazu } : undefined, 'společník');
    }
  }

  return {
    ico: basic.ico,
    name: basic.obchodniJmeno.replace(/\s+/g, ' ').trim(),
    dic: basic.dic ?? null,
    legalFormCode: basic.pravniForma ?? null,
    legalForm: legalFormName(basic.pravniForma),
    address: mapAddress(basic.sidlo),
    naceCodes,
    primaryNace,
    employeeCategoryCode,
    employeeCategory: employeeCategoryName(employeeCategoryCode),
    foundedOn: basic.datumVzniku ?? null,
    dissolvedOn: basic.datumZaniku ?? null,
    inInsolvency: (vrRecord?.insolvence ?? []).some((i) => !i.datumVymazu),
    persons,
    corporateShareholders,
  };
}

// ---------------------------------------------------------------- HTTP klient

export interface AresClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class AresClient implements CompanyRegistry {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: AresClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest';
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchFn = options.fetch ?? fetch;
  }

  private async request<T>(path: string, body?: unknown): Promise<T | null> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new RegistryUnavailableError();
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new RegistryUnavailableError(`ARES vrátil chybu ${res.status}.`);
    return (await res.json()) as T;
  }

  async getByIco(ico: string): Promise<RegistryCompany | null> {
    const basic = await this.request<AresBasic>(`/ekonomicke-subjekty/${ico}`);
    if (!basic) return null;
    const reg = basic.seznamRegistraci ?? {};
    const [res, vr] = await Promise.all([
      reg.stavZdrojeRes === 'AKTIVNI' ? this.request<AresRes>(`/ekonomicke-subjekty-res/${ico}`).catch(() => null) : null,
      reg.stavZdrojeVr === 'AKTIVNI' ? this.request<AresVr>(`/ekonomicke-subjekty-vr/${ico}`).catch(() => null) : null,
    ]);
    return mapAresCompany(basic, res, vr);
  }

  async search(query: string, limit = 10): Promise<RegistrySearchHit[]> {
    const data = await this.request<{ ekonomickeSubjekty?: AresBasic[] }>('/ekonomicke-subjekty/vyhledat', {
      obchodniJmeno: query,
      pocet: limit,
      start: 0,
    });
    return (data?.ekonomickeSubjekty ?? []).map((s) => ({
      ico: s.ico,
      name: s.obchodniJmeno.replace(/\s+/g, ' ').trim(),
      address: s.sidlo?.textovaAdresa ?? null,
      legalForm: legalFormName(s.pravniForma),
    }));
  }
}
