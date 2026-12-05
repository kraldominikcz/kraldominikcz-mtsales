import { describe, expect, it } from 'vitest';
import { emailDomain, formatCzk, formatPhone, normalizeIco, normalizePhone, parseCzk } from './format';

describe('IČO', () => {
  it('platná IČO projdou (včetně doplnění nul)', () => {
    expect(normalizeIco('08209324')).toBe('08209324');
    expect(normalizeIco('8209324')).toBe('08209324');
    expect(normalizeIco('27082440')).toBe('27082440');
    expect(normalizeIco('25596641')).toBe('25596641');
  });
  it('neplatný kontrolní součet nebo znaky neprojdou', () => {
    expect(normalizeIco('08209325')).toBeNull();
    expect(normalizeIco('1234567a')).toBeNull();
    expect(normalizeIco('123456789')).toBeNull();
    expect(normalizeIco('')).toBeNull();
  });
});

describe('telefon', () => {
  it.each([
    ['777 123 456', '+420777123456'],
    ['+420 777 123 456', '+420777123456'],
    ['00420777123456', '+420777123456'],
    ['420777123456', '+420777123456'],
    ['+421 905 123 456', '+421905123456'],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out));
  it('nesmysl → null', () => {
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
  });
  it('formát pro zobrazení', () => {
    expect(formatPhone('+420777123456')).toBe('+420 777 123 456');
    expect(formatPhone('+421905123456')).toBe('+421905123456');
  });
});

describe('koruny', () => {
  it('parsování na haléře', () => {
    expect(parseCzk('393,78')).toBe(39378);
    expect(parseCzk('1 181,34 Kč')).toBe(118134);
    expect(parseCzk('99')).toBe(9900);
    expect(parseCzk('12,345')).toBeNull();
    expect(parseCzk('abc')).toBeNull();
  });
  it('formát pro zobrazení', () => {
    expect(formatCzk(145696).replace(/\s/g, ' ')).toBe('1 456,96 Kč');
    expect(formatCzk(9900, { withUnit: false })).toBe('99,00');
  });
});

describe('e-mailová doména', () => {
  it('vrací doménu malými písmeny', () => {
    expect(emailDomain('Jan@Firma.CZ')).toBe('firma.cz');
    expect(emailDomain('bez-zavinace')).toBeNull();
  });
});
