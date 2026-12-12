import { cude, cufe, softwareSecurityCode, UuidParts } from './cufe';

describe('CUFE / CUDE / SoftwareSecurityCode', () => {
  const base = (over: Partial<UuidParts>): UuidParts => ({
    documentId: '', date: '', time: '', lineExtension: 0, iva: 0, inc: 0, ica: 0, payable: 0, issuerNit: '', buyerId: '', environment: 1, ...over,
  });

  it('reproduces the anexo 11.2.1 worked CUFE example exactly', () => {
    const p = base({
      documentId: '323200000129', date: '2019-01-16', time: '10:53:10-05:00', lineExtension: 1500000, iva: 285000,
      payable: 1785000, issuerNit: '700085371', buyerId: '800199436', environment: 1,
    });
    expect(cufe(p, '693ff6f2a553c3646a063436fd4dd9ded0311471')).toBe(
      '8bb918b19ba22a694f1da11c643b5e9de39adf60311cf179179e9b33381030bcd4c3c3f156c506ed5908f9276f5bd9b4',
    );
  });

  it('reproduces the anexo 11.4.3 worked CUDE example for a nota credito exactly (PIN, not ClTec)', () => {
    const p = base({
      documentId: '8110007871', date: '2019-01-12', time: '07:00:00-05:00', lineExtension: 5000, iva: 950, payable: 5950,
      issuerNit: '900373076', buyerId: '8355990', environment: 1,
    });
    expect(cude(p, '12301')).toBe(
      '907e4444decc9e59c160a2fb3b6659b33dc5b632a5008922b9a62f83f757b1c448e47f5867f2b50dbdb96f48c7681168',
    );
  });

  // Not anexo vectors: values read from DIAN's own example XMLs (their cbc:Note holds the composition string).
  it('reproduces the CUFE of DIAN example "Consumidor Final.xml" (technical key from its Note)', () => {
    const p = base({
      documentId: 'SETP990058987', date: '2019-11-28', time: '18:14:37-05:00', lineExtension: 1720000, iva: 342000,
      payable: 2023060, issuerNit: '99998888', buyerId: '2222222222', environment: 2,
    });
    expect(cufe(p, 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c')).toBe(
      'b629c5d2a9bea378550e74f3f376bc9aa85d09d8ff6d7455f689599d4b4f1c39b6f670feb1d93aee376c716817807a1c',
    );
  });

  it('reproduces the CUDE of DIAN example "CreditNote.xml" (PIN 20191 read from its Note); the example hashes NIT 900508908, not its supplier', () => {
    const p = base({
      documentId: 'NC3', date: '2019-06-21', time: '09:15:23-05:00', lineExtension: 12600.06, iva: 2394.01,
      payable: 14994.07, issuerNit: '900508908', buyerId: '900108281', environment: 2,
    });
    expect(cude(p, '20191')).toBe(
      'da3af05f963db5cff231d1171a810f5f55eb08615f22dc239fff55fa927be5cf6caade8bfa4f1f70c067dbb9ed30c009',
    );
  });

  it('SoftwareSecurityCode (anexo 11.8, no worked example in the anexo): fixture-derived vector from CreditNote.xml (software id + PIN 20191 + NC3)', () => {
    expect(softwareSecurityCode('56f2ae4e-9812-4fad-9255-08fcfcd5ccb0', '20191', 'NC3')).toBe(
      '14737ed1737fb4761d3e6ab809bc455b2e2c3fcf96b4e5077bd4b15cf1b9c61f3f3791bc75538b3e457a6c1aec68d455',
    );
  });

  it('truncates amounts to two decimals instead of rounding (anexo 11.2)', () => {
    const a = base({ documentId: 'A1', lineExtension: 100.999, payable: 100.999 });
    const b = base({ documentId: 'A1', lineExtension: 100.99, payable: 100.99 });
    expect(cufe(a, 'k')).toBe(cufe(b, 'k'));
  });
});
