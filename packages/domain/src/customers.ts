import type { Permission } from './permissions';
import { toPragueDate, type IsoDate } from './workCalendar';

/**
 * Smí uživatel firmu upravovat (údaje, kontakty, služby, předání)?
 * Vlastník vždy, ostatní jen s oprávněním customers.manageAll (manažer). SPEC 5.1.
 */
export function canEditCompany(
  user: { id: string; permissions: ReadonlySet<Permission> },
  company: { ownerId: string },
): boolean {
  return company.ownerId === user.id || user.permissions.has('customers.manageAll');
}

/** Interní poznámku k firmě vidí jen vlastník a manažeři (SPEC 5.1). */
export const canSeeInternalNote = canEditCompany;

export type CommitmentStatus = 'none' | 'expired' | 'within1' | 'within3' | 'within6' | 'later';

function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/**
 * Stav konce závazku vzhledem k dnešku (pražský čas). Hranice 1, 3 a 6 měsíců odpovídají
 * retenčním úkolům (SPEC 6.5).
 */
export function commitmentStatus(commitmentEnd: IsoDate | null, now: Date = new Date()): CommitmentStatus {
  if (!commitmentEnd) return 'none';
  const today = toPragueDate(now);
  if (commitmentEnd < today) return 'expired';
  if (commitmentEnd <= addMonths(today, 1)) return 'within1';
  if (commitmentEnd <= addMonths(today, 3)) return 'within3';
  if (commitmentEnd <= addMonths(today, 6)) return 'within6';
  return 'later';
}

export { addMonths };

/** Nejbližší budoucí konec závazku ze seznamu (nebo null). */
export function nextCommitmentEnd(dates: (IsoDate | null)[], now: Date = new Date()): IsoDate | null {
  const today = toPragueDate(now);
  const future = dates.filter((d): d is IsoDate => Boolean(d) && (d as string) >= today).sort();
  return future[0] ?? null;
}

/** Kód 2místného oddílu CZ-NACE (např. „61“ z „61200“) – pro „stejný obor“. */
export const naceDivision = (code: string | null | undefined) => (code && code.length >= 2 ? code.slice(0, 2) : null);

