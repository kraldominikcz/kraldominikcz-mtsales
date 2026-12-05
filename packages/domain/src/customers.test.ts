import { describe, expect, it } from 'vitest';
import { addMonths, canEditCompany, commitmentStatus, naceDivision, nextCommitmentEnd } from './customers';
import { permissionsFor } from './permissions';

const now = new Date('2026-12-05T10:00:00+01:00');

describe('canEditCompany', () => {
  const sales = { id: 'a', permissions: permissionsFor(['sales']) };
  const manager = { id: 'm', permissions: permissionsFor(['manager']) };
  it('vlastník ano, kolega ne, manažer ano', () => {
    expect(canEditCompany(sales, { ownerId: 'a' })).toBe(true);
    expect(canEditCompany(sales, { ownerId: 'b' })).toBe(false);
    expect(canEditCompany(manager, { ownerId: 'b' })).toBe(true);
  });
});

describe('commitmentStatus', () => {
  it.each([
    [null, 'none'],
    ['2026-12-04', 'expired'],
    ['2026-12-05', 'within1'],
    ['2027-01-05', 'within1'],
    ['2027-01-06', 'within3'],
    ['2027-03-05', 'within3'],
    ['2027-06-05', 'within6'],
    ['2027-06-06', 'later'],
  ])('%s → %s', (date, status) => {
    expect(commitmentStatus(date, now)).toBe(status);
  });
});

describe('pomocné funkce', () => {
  it('addMonths respektuje konec měsíce', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });
  it('nejbližší budoucí konec závazku', () => {
    expect(nextCommitmentEnd(['2027-05-01', null, '2026-01-01', '2027-02-01'], now)).toBe('2027-02-01');
    expect(nextCommitmentEnd([null], now)).toBeNull();
  });
  it('oddíl CZ-NACE', () => {
    expect(naceDivision('61200')).toBe('61');
    expect(naceDivision(null)).toBeNull();
  });
});
