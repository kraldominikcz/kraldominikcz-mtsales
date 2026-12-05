import { commitmentStatus, type CommitmentStatus } from '@mtsales/domain';

export { formatCzk, formatPhone } from '@mtsales/shared';

/** „2027-06-30“ → „30. 6. 2027“ */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${m}. ${y}`;
}

/** Okamžik (ISO s časem) → „6. 12. 2026 9:05“ v čase Prahy. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Prague' });
}

/** Okamžik (ISO s časem) → kalendářní den v Praze „6. 12. 2026“. */
export function formatPragueDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' });
}

/** Barva a popis konce závazku (retence: 6, 3 a 1 měsíc). */
export function commitmentBadge(iso: string | null): { color: string; label: string; status: CommitmentStatus } {
  const status = commitmentStatus(iso);
  const map: Record<CommitmentStatus, { color: string; label: string }> = {
    none: { color: 'gray', label: 'bez závazku' },
    expired: { color: 'gray', label: 'po konci závazku' },
    within1: { color: 'red', label: 'do 1 měsíce' },
    within3: { color: 'orange', label: 'do 3 měsíců' },
    within6: { color: 'yellow', label: 'do 6 měsíců' },
    later: { color: 'green', label: '' },
  };
  return { ...map[status], status };
}
