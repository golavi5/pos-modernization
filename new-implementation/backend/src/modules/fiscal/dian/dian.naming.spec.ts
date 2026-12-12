import { xmlFileName, zipFileName } from './dian.naming';

/** Worked examples of anexo 6.5.7 and 6.5.8: NIT 800197268, software propio, year 2019. */
describe('DIAN file names', () => {
  const f = (sequence: number) => ({ nit: '800197268', year: 2019, sequence });

  it('reproduces the anexo examples', () => {
    expect(xmlFileName('nc', f(1))).toBe('nc08001972680001900000001.xml');
    expect(xmlFileName('nd', f(3))).toBe('nd08001972680001900000003.xml');
    expect(zipFileName(f(8))).toBe('z08001972680001900000008.zip');
    // The anexo writes this as its "eleventh" invoice; in hexadecimal 0x11 is the 17th (VERIFY, dian.naming.ts).
    expect(xmlFileName('fv', f(0x11))).toBe('fv08001972680001900000011.xml');
    expect(zipFileName(f(0x11))).toBe('z08001972680001900000011.zip');
  });

  it('writes the counter in hexadecimal up to FFFFFFFF', () => {
    expect(xmlFileName('fv', f(11))).toBe('fv0800197268000190000000B.xml');
    expect(xmlFileName('fv', f(0xffffffff))).toBe(
      'fv080019726800019FFFFFFFF.xml',
    );
  });

  it.each([
    { nit: '800197268-4', year: 2019, sequence: 1 },
    { nit: '12345678901', year: 2019, sequence: 1 },
    { nit: '800197268', year: 19, sequence: 1 },
    { nit: '800197268', year: 2019, sequence: 0 },
    { nit: '800197268', year: 2019, sequence: 0x100000000 },
  ])('refuses %j', (bad) => {
    expect(() => zipFileName(bad)).toThrow();
  });
});
