import { colombiaStamp, money, percent, quantity, roundHalfEven, truncated2 } from './ubl.format';

describe('UBL number and date formatting', () => {
  it('rounds half to even (anexo 5.2.1)', () => {
    expect(roundHalfEven(0.125, 2)).toBe(0.12);
    expect(roundHalfEven(0.135, 2)).toBe(0.14);
    expect(roundHalfEven(2.5, 0)).toBe(2);
    expect(roundHalfEven(3.5, 0)).toBe(4);
    expect(roundHalfEven(999.9999999, 2)).toBe(1000);
  });

  it('writes amounts with point and two decimals, no separators', () => {
    expect(money(1500000)).toBe('1500000.00');
    expect(money(285000.4)).toBe('285000.40');
    expect(percent(19)).toBe('19.00');
  });

  it('truncates for CUFE/CUDE (anexo 11.2)', () => {
    expect(truncated2(1785000)).toBe('1785000.00');
    expect(truncated2(235.289)).toBe('235.28');
  });

  it('keeps at least two decimals in quantities and at most six', () => {
    expect(quantity(3)).toBe('3.00');
    expect(quantity(100)).toBe('100.00');
    expect(quantity(2.5)).toBe('2.50');
    expect(quantity(0.123456)).toBe('0.123456');
  });

  it('stamps Colombian time at UTC-05:00', () => {
    expect(colombiaStamp(new Date('2026-12-12T20:30:10Z'))).toEqual({ date: '2026-12-12', time: '15:30:10-05:00' });
    expect(colombiaStamp(new Date('2026-12-13T02:00:00Z'))).toEqual({ date: '2026-12-12', time: '21:00:00-05:00' });
  });
});
