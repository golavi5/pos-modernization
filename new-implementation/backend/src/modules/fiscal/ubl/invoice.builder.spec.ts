import { readFileSync } from 'fs';
import { join } from 'path';
import { cufe } from './cufe';
import { buildInvoiceXml } from './invoice.builder';
import { SIGNATURE_SLOT } from './ubl.types';
import * as d from './ubl.test-data.spec-util';
import { parseXml, q, qAll, text, XNode } from './xml-tree.spec-util';
import { validateUnsigned } from './xsd-validator.spec-util';

const build = (lines = [d.LINE_19], buyer = d.BUYER, over = {}) => buildInvoiceXml(d.invoice(lines, over), d.CTX, d.extras(buyer), d.NOW);
const MIXED = [d.LINE_19, d.LINE_EXEMPT, d.LINE_DISCOUNT, d.LINE_BAG];

describe('buildInvoiceXml', () => {
  it.each([
    ['identified buyer, mixed lines (19%, exempt, discount, bag tax)', MIXED, d.BUYER],
    ['consumidor final (anexo FAK: 222222222222, type 13, R-99-PN, ZZ)', [d.LINE_19], null],
  ])('validates against DIAN UBL-Invoice-2.1.xsd and DianExtensions: %s', async (_n, lines, buyer) => {
    expect(await validateUnsigned(build(lines, buyer as never).xml, 'Invoice')).toEqual([]);
  });

  it('validates a credit sale with its due date', async () => {
    const r = buildInvoiceXml(d.invoice([d.LINE_19]), d.CTX, { buyer: d.BUYER, payment: { form: 2, meansCode: '48', dueDate: '2026-12-30' } }, d.NOW);
    expect(await validateUnsigned(r.xml, 'Invoice')).toEqual([]);
    expect(r.xml).toContain('<cbc:PaymentDueDate>2026-12-30</cbc:PaymentDueDate>');
  });

  it('is unsigned: the signature slot appears exactly once, nothing reads a certificate', () => {
    const { xml } = build();
    expect(xml.split(SIGNATURE_SLOT)).toHaveLength(2);
    expect(xml).not.toContain('ds:Signature');
    expect(xml.indexOf('sts:DianExtensions')).toBeLessThan(xml.indexOf(SIGNATURE_SLOT));
  });

  it('is deterministic: same input and now give the same XML and CUFE', () => {
    expect(build(MIXED)).toEqual(build(MIXED));
  });

  it('stamps the Colombian date/time of `now` and the CUFE it computes is the one in the XML', () => {
    const r = build(MIXED);
    const x = parseXml(r.xml);
    expect([text(x, 'cbc:IssueDate'), text(x, 'cbc:IssueTime')]).toEqual(['2026-12-12', '15:30:10-05:00']);
    expect(text(x, 'cbc:UUID')).toBe(r.uuid);
    expect(r.uuid).toMatch(/^[0-9a-f]{96}$/);
    // Recompute from what the XML says (anexo 11.2.2 XPaths) with the technical key.
    const iva = qAll(x, 'cac:TaxTotal').find((t) => text(t, 'cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID') === '01')!;
    const again = cufe(
      {
        documentId: text(x, 'cbc:ID')!, date: text(x, 'cbc:IssueDate')!, time: text(x, 'cbc:IssueTime')!,
        lineExtension: Number(text(x, 'cac:LegalMonetaryTotal/cbc:LineExtensionAmount')), iva: Number(text(iva, 'cbc:TaxAmount')), inc: 0, ica: 0,
        payable: Number(text(x, 'cac:LegalMonetaryTotal/cbc:PayableAmount')),
        issuerNit: text(x, 'cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID')!,
        buyerId: text(x, 'cac:AccountingCustomerParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID')!, environment: 2,
      },
      d.CTX.technicalKey,
    );
    expect(again).toBe(r.uuid);
  });

  describe('money (anexo 5.2.1, FAU02-FAU14, FAS)', () => {
    const n = (x: XNode, p: string) => Number(text(x, p));

    it('totals are consistent for 19%, exempt, discounted and bag lines; bag tax is in payable but not in the CUFE IVA', () => {
      const x = parseXml(build(MIXED).xml);
      const m = 'cac:LegalMonetaryTotal/';
      // base: 30000 + 50000 + 250000 + 0
      expect(n(x, m + 'cbc:LineExtensionAmount')).toBe(330000);
      expect(n(x, m + 'cbc:TaxExclusiveAmount')).toBe(330000);
      const taxTotals = qAll(x, 'cac:TaxTotal');
      const amounts = taxTotals.map((t) => [text(t, 'cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID'), n(t, 'cbc:TaxAmount')]);
      expect(amounts).toEqual([['01', 53200], ['22', 60]]); // 5700 + 47500 IVA; 2 x 30 bags
      // FAU06: LineExtension + header tax totals; FAU14: payable
      expect(n(x, m + 'cbc:TaxInclusiveAmount')).toBe(330000 + 53200 + 60);
      expect(n(x, m + 'cbc:PayableAmount')).toBe(383260);
      // FAV06 per line: LineExtension = price x qty - discount
      const l3 = qAll(x, 'cac:InvoiceLine')[2];
      expect(n(l3, 'cbc:LineExtensionAmount')).toBe(n(l3, 'cac:Price/cbc:PriceAmount') * n(l3, 'cac:Price/cbc:BaseQuantity') - n(l3, 'cac:AllowanceCharge/cbc:Amount'));
      expect(text(x, 'cbc:LineCountNumeric')).toBe('4');
    });

    it('reports IVA 19% and exempt 0% as separate subtotals of one IVA TaxTotal; exempt keeps its base with 0.00 tax', () => {
      const iva = qAll(parseXml(build([d.LINE_19, d.LINE_EXEMPT]).xml), 'cac:TaxTotal')[0];
      const subs = qAll(iva, 'cac:TaxSubtotal').map((s) => [text(s, 'cac:TaxCategory/cbc:Percent'), text(s, 'cbc:TaxableAmount'), text(s, 'cbc:TaxAmount')]);
      expect(subs).toEqual([['0.00', '50000.00', '0.00'], ['19.00', '30000.00', '5700.00']]);
    });

    it('formats every amount with a point and two decimals, with currencyID COP', () => {
      const { xml } = build(MIXED);
      const amounts = [...xml.matchAll(/<cbc:(?:\w*Amount)[^>]*currencyID="COP"[^>]*>([^<]*)</g)].map((m) => m[1]);
      expect(amounts.length).toBeGreaterThan(10);
      expect(amounts.every((a) => /^\d+\.\d{2}$/.test(a))).toBe(true);
    });

    it('accepts a net unit price already split from IVA by the sales layer, and rejects a tax-included unit price', () => {
      expect(() => build([{ ...d.LINE_19, unitPrice: 11900 }])).toThrow(/unitPrice must exclude IVA/);
      expect(() => build([{ ...d.LINE_19, ivaAmount: 6900, total: 36900 }])).toThrow(/ivaAmount/);
      expect(() => build([{ ...d.LINE_19, total: 99999 }])).toThrow(/line totals/);
    });
  });

  it('escapes names, addresses and notes: markup in fields cannot add elements (anexo values stay text)', async () => {
    const evil = { ...d.BUYER, name: 'A & B <S.A.S> "Ñandú" \'x\' ]]><injected/>', address: { ...d.BUYER.address!, line: 'Cra 7 #1 <b>&amp;</b> ñ' } };
    const line = { ...d.LINE_19, description: 'Café <script>&</script>\u0000' };
    const r = buildInvoiceXml(d.invoice([line], { headNote: 'nota <x/> & más' }), d.CTX, d.extras(evil), d.NOW);
    expect(r.xml).not.toMatch(/<injected|<script|<b>|<x\/>/);
    const x = parseXml(r.xml);
    expect(text(x, 'cac:AccountingCustomerParty/cac:Party/cac:PartyName/cbc:Name')).toBe(evil.name);
    expect(text(x, 'cac:InvoiceLine/cac:Item/cbc:Description')).toBe('Café <script>&</script>');
    expect(text(x, 'cbc:Note')).toBe('nota <x/> & más');
    expect(text(x, 'cac:AccountingSupplierParty/cac:Party/cac:PartyName/cbc:Name')).toBe('A & M INTERNACIONAL DE COMERCIO SAS');
    expect(await validateUnsigned(r.xml, 'Invoice')).toEqual([]);
  });

  it('rejects numbers and dates the DIAN would reject (FAD05, FAB07/FAB08)', () => {
    expect(() => build([d.LINE_19], d.BUYER, { number: 995000001 })).toThrow(/outside/);
    expect(() => build([d.LINE_19], d.BUYER, { prefix: 'XX' })).toThrow(/prefix/);
    expect(() => buildInvoiceXml(d.invoice([d.LINE_19]), { ...d.CTX, numbering: { ...d.CTX.numbering, endDate: '2026-01-01' } }, d.extras(), d.NOW)).toThrow(/authorisation period/);
    expect(() => buildInvoiceXml(d.invoice([d.LINE_19]), d.CTX, { buyer: d.BUYER, payment: { form: 2, meansCode: '10' } }, d.NOW)).toThrow(/dueDate/);
    expect(() => build([])).toThrow(/at least one line/);
  });

  describe("compared with DIAN's example 'Consumidor Final.xml' (semantic, not byte-for-byte)", () => {
    const fx = parseXml(readFileSync(join(__dirname, 'fixtures', 'Consumidor Final.xml'), 'utf8'));
    const line5 = { ...d.LINE_19, code: 'AOHV84-225', description: 'Acarreo', unitPrice: 40000, quantity: 1, subtotal: 40000, ivaAmount: 7600, total: 47600 };
    const ours = parseXml(buildInvoiceXml(d.invoice([d.LINE_DISCOUNT, line5, d.LINE_BAG]), d.CTX, d.extras(null), d.NOW).xml);
    const E = 'ext:UBLExtensions/ext:UBLExtension[1]/ext:ExtensionContent/sts:DianExtensions/';

    const same = (path: string, fxPath = path, attr?: string) => {
      const a = attr ? q(fx, fxPath)?.attrs[attr] : text(fx, fxPath);
      const b = attr ? q(ours, path)?.attrs[attr] : text(ours, path);
      expect(a).toBeDefined();
      expect(Number.isNaN(Number(a)) ? b : Number(b)).toEqual(Number.isNaN(Number(a)) ? a : Number(a));
    };

    it.each([
      'cbc:UBLVersionID', 'cbc:ProfileExecutionID', 'cbc:ID', 'cbc:InvoiceTypeCode', 'cbc:DocumentCurrencyCode',
      E + 'sts:InvoiceControl/sts:InvoiceAuthorization', E + 'sts:InvoiceControl/sts:AuthorizationPeriod/cbc:StartDate',
      E + 'sts:InvoiceControl/sts:AuthorizationPeriod/cbc:EndDate', E + 'sts:InvoiceControl/sts:AuthorizedInvoices/sts:Prefix',
      E + 'sts:InvoiceControl/sts:AuthorizedInvoices/sts:From', E + 'sts:InvoiceControl/sts:AuthorizedInvoices/sts:To',
      E + 'sts:InvoiceSource/cbc:IdentificationCode', E + 'sts:SoftwareProvider/sts:ProviderID', E + 'sts:SoftwareProvider/sts:SoftwareID',
      E + 'sts:AuthorizationProvider/sts:AuthorizationProviderID',
      'cac:AccountingSupplierParty/cbc:AdditionalAccountID', 'cac:AccountingSupplierParty/cac:Party/cac:PhysicalLocation/cac:Address/cbc:ID',
      'cac:AccountingSupplierParty/cac:Party/cac:PhysicalLocation/cac:Address/cbc:CityName',
      'cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID', 'cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:RegistrationName',
      'cac:AccountingSupplierParty/cac:Party/cac:PartyLegalEntity/cac:CorporateRegistrationScheme/cbc:ID',
      'cac:AccountingCustomerParty/cbc:AdditionalAccountID',
    ])('same value at %s', (p) => same(p));

    it.each([
      ['cbc:UUID', 'schemeID'], ['cbc:UUID', 'schemeName'],
      [E + 'sts:SoftwareProvider/sts:ProviderID', 'schemeAgencyID'], [E + 'sts:SoftwareProvider/sts:ProviderID', 'schemeID'],
      [E + 'sts:SoftwareProvider/sts:ProviderID', 'schemeName'], [E + 'sts:AuthorizationProvider/sts:AuthorizationProviderID', 'schemeID'],
      [E + 'sts:InvoiceSource/cbc:IdentificationCode', 'listSchemeURI'],
      ['cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID', 'schemeID'],
      ['cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID', 'schemeName'],
      ['cac:AccountingCustomerParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID', 'schemeName'],
    ])('same attribute at %s @%s', (p, a) => same(p, p, a));

    it('intentional differences: the anexo prevails over the example', () => {
      // 13.2.5.1 operation type "10 Estandar"; the example still says the legacy "01".
      expect([text(fx, 'cbc:CustomizationID'), text(ours, 'cbc:CustomizationID')]).toEqual(['01', '10']);
      // FAD03 literal; the example only says "DIAN 2.1".
      expect([text(fx, 'cbc:ProfileID'), text(ours, 'cbc:ProfileID')]).toEqual(['DIAN 2.1', 'DIAN 2.1: Factura Electrónica de Venta']);
      // FAK62: consumidor final is twelve 2s; the example has ten.
      const id = 'cac:AccountingCustomerParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID';
      expect([text(fx, id), text(ours, id)]).toEqual(['2222222222', '222222222222']);
      // FAK40/FAK41: ZZ "No aplica"; the example uses ZY "No causa" and a longer name.
      const sch = 'cac:AccountingCustomerParty/cac:Party/cac:PartyTaxScheme/cac:TaxScheme/';
      expect([text(fx, sch + 'cbc:ID'), text(ours, sch + 'cbc:ID'), text(ours, sch + 'cbc:Name')]).toEqual(['ZY', 'ZZ', 'No aplica']);
      // FAK61: PartyIdentification is mandatory for consumidor final; the example omits it.
      expect([q(fx, 'cac:AccountingCustomerParty/cac:Party/cac:PartyIdentification'), text(ours, 'cac:AccountingCustomerParty/cac:Party/cac:PartyIdentification/cbc:ID')]).toEqual([undefined, '222222222222']);
      // 13.2.2: tax 22 is "INC Bolsas"; the example calls it "Bolsas".
      expect(text(qAll(ours, 'cac:InvoiceLine')[2], 'cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:Name')).toBe('INC Bolsas');
      // The discount percentage is derived (50000/300000 = 16.67); the example says 25, which contradicts its own amounts.
      expect([text(qAll(fx, 'cac:InvoiceLine')[0], 'cac:AllowanceCharge/cbc:MultiplierFactorNumeric'), text(qAll(ours, 'cac:InvoiceLine')[0], 'cac:AllowanceCharge/cbc:MultiplierFactorNumeric')]).toEqual(['25', '16.67']);
      // Not built (no field in EmissionLine/InvoiceDocument or not needed): header allowances/charges, gift and excluded
      // lines, withholdings, delivery, order/despatch references, prepayment, exchange rates, cbc:Note composition string,
      // TaxPointDate, InvoicePeriod, DueDate, FreeOfChargeIndicator, line notes.
    });

    const lineCases: [string, number, number][] = [['discounted line', 1, 1], ['plain taxed line (Acarreo)', 5, 2]];
    const linePaths = [
      'cbc:ID', 'cbc:LineExtensionAmount', 'cac:TaxTotal/cbc:TaxAmount', 'cac:TaxTotal/cac:TaxSubtotal/cbc:TaxableAmount',
      'cac:TaxTotal/cac:TaxSubtotal/cbc:TaxAmount', 'cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cbc:Percent',
      'cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID', 'cac:Item/cbc:Description', 'cac:Price/cbc:PriceAmount', 'cac:Price/cbc:BaseQuantity',
    ];
    it.each(lineCases)('%s matches line %i of the example', (_n, fxIdx, ourIdx) => {
      const a = qAll(fx, 'cac:InvoiceLine')[fxIdx - 1];
      const b = qAll(ours, 'cac:InvoiceLine')[ourIdx - 1];
      for (const p of linePaths.filter((x) => x !== 'cbc:ID')) expect([p, Number.isNaN(Number(text(a, p))) ? text(b, p) : Number(text(b, p))]).toEqual([p, Number.isNaN(Number(text(a, p))) ? text(a, p) : Number(text(a, p))]);
    });

    it('discount block and bag line match the example values', () => {
      const a = qAll(fx, 'cac:InvoiceLine')[0];
      const b = qAll(ours, 'cac:InvoiceLine')[0];
      for (const p of ['cac:AllowanceCharge/cbc:Amount', 'cac:AllowanceCharge/cbc:BaseAmount', 'cac:AllowanceCharge/cbc:ChargeIndicator']) expect(text(b, p)?.replace(/\.00$/, '')).toBe(text(a, p)?.replace(/\.00$/, ''));
      const bagA = qAll(fx, 'cac:InvoiceLine')[5];
      const bagB = qAll(ours, 'cac:InvoiceLine')[2];
      for (const p of ['cbc:LineExtensionAmount', 'cac:TaxTotal/cbc:TaxAmount', 'cac:TaxTotal/cac:TaxSubtotal/cbc:PerUnitAmount', 'cac:TaxTotal/cac:TaxSubtotal/cbc:BaseUnitMeasure', 'cac:TaxTotal/cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID']) {
        expect([p, Number(text(bagB, p))]).toEqual([p, Number(text(bagA, p))]);
      }
    });
  });
});
