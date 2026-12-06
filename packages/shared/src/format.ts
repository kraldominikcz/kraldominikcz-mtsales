/** Formáty a validace společné pro server i aplikaci. */

/** IČO: 8 číslic, kontrolní součet modulo 11 (kratší se doplní nulami zleva). */
export function normalizeIco(value: string): string | null {
  const digits = value.replace(/\s/g, '');
  if (!/^\d{1,8}$/.test(digits)) return null;
  const ico = digits.padStart(8, '0');
  const sum = [...ico.slice(0, 7)].reduce((acc, d, i) => acc + Number(d) * (8 - i), 0);
  const mod = sum % 11;
  const check = mod === 0 ? 1 : mod === 1 ? 0 : 11 - mod;
  return check === Number(ico[7]) ? ico : null;
}

/**
 * Telefon → mezinárodní tvar bez mezer (+420777123456).
 * Česká čísla bez předvolby se doplní o +420. Vrací null pro zjevně neplatný vstup.
 */
export function normalizePhone(value: string): string | null {
  let s = value.trim().replace(/[\s\-().\/]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^\d{9}$/.test(s)) s = '+420' + s;
  if (/^420\d{9}$/.test(s)) s = '+' + s;
  return /^\+\d{8,15}$/.test(s) ? s : null;
}

/** +420777123456 → „+420 777 123 456“. */
export function formatPhone(value: string): string {
  const m = /^\+420(\d{3})(\d{3})(\d{3})$/.exec(value);
  return m ? `+420 ${m[1]} ${m[2]} ${m[3]}` : value;
}

/** „1 234,56“ / „1234.5“ → haléře (123456). Vrací null pro neplatný vstup. */
export function parseCzk(value: string): number | null {
  const s = value.replace(/\s| |Kč/gi, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Haléře → „1 234,56 Kč“. */
export function formatCzk(halere: number, options: { withUnit?: boolean } = {}): string {
  const text = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    halere / 100,
  );
  return options.withUnit === false ? text : `${text} Kč`;
}

/** Domény freemailů – nepoužívají se k propojování firem podle e-mailu. */
export const FREEMAIL_DOMAINS = new Set([
  'gmail.com', 'seznam.cz', 'email.cz', 'post.cz', 'centrum.cz', 'atlas.cz', 'volny.cz', 'tiscali.cz',
  'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'yahoo.com', 'quick.cz', 'azet.sk',
]);

export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return domain.includes('.') ? domain : null;
}

/** Česká množná čísla: plural(1, 'úkol', 'úkoly', 'úkolů') → „úkol“, 3 → „úkoly“, 5 → „úkolů“. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}
