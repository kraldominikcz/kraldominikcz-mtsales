/**
 * Stáhne číselníky z ARES a uloží je do src/ares/codebooks.json (jen platné položky, české názvy).
 * Spuštění: pnpm --filter @mtsales/integrations update:ares-codebooks
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_ = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ciselniky-nazevniky/vyhledat';
const CODEBOOKS = { employeeCategory: 'KategoriePoctuPracovniku', legalForm: 'PravniForma', nace: 'CzNace' } as const;

interface Item {
  kod: string;
  nazev: { kodJazyka: string; nazev: string }[];
  platnostDo?: string;
}

async function fetchCodebook(kodCiselniku: string): Promise<Record<string, string>> {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kodCiselniku, zdrojCiselniku: 'res' }),
  });
  if (!res.ok) throw new Error(`${kodCiselniku}: HTTP ${res.status}`);
  const data = (await res.json()) as { ciselniky: { polozkyCiselniku: Item[] }[] };
  const out: Record<string, string> = {};
  const today = new Date().toISOString().slice(0, 10);
  for (const item of data.ciselniky[0]?.polozkyCiselniku ?? []) {
    if (item.platnostDo && item.platnostDo < today) continue;
    const name = item.nazev.find((n) => n.kodJazyka === 'cs')?.nazev;
    if (name) out[item.kod] = name;
  }
  return out;
}

const result: Record<string, unknown> = { source: 'ARES – ciselniky-nazevniky (zdroj res)', downloadedAt: new Date().toISOString() };
for (const [key, code] of Object.entries(CODEBOOKS)) result[key] = await fetchCodebook(code);
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/ares/codebooks.json');
writeFileSync(target, JSON.stringify(result, null, 1) + '\n');
console.log(`Uloženo: ${target}`);
