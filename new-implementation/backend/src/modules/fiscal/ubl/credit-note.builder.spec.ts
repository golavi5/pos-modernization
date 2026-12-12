import { readFileSync } from 'fs';
import { join } from 'path';
import { buildCreditNoteXml } from './credit-note.builder';
import { cude } from './cufe';
import * as d from './ubl.test-data.spec-util';
import { parseXml, qAll, text } from './xml-tree.spec-util';
import { validateUnsigned } from './xsd-validator.spec-util';

const build = (lines = [d.LINE_19, d.LINE_EXEMPT], over = {}, buyer: Parameters<typeof d.extras>[0] = d.BUYER) =>
  buildCreditNoteXml(d.creditNote(lines, over), d.CTX, d.extras(buyer), d.NOW);

describe('buildCreditNoteXml', () => {
  it.each([['identified buyer', d.BUYER], ['consumidor final', null]])('validates against DIAN UBL-CreditNote-2.1.xsd and DianExtensions: %s', async (_n, buyer) => {
    expect(await validateUnsigned(build([d.LINE_19, d.LINE_BAG], {}, buyer).xml, 'CreditNote')).toEqual([]);
  });

  it('is type 91 / operation 20, has no InvoiceControl, and references the original invoice (CBG03-CBG06)', () => {
    const x = parseXml(build().xml);
    expect(text(x, 'cbc:CreditNoteTypeCode')).toBe('91');
    expect(text(x, 'cbc:CustomizationID')).toBe('20');
    expect(text(x, 'cbc:ProfileID')).toBe('DIAN 2.1: Nota Crédito de Factura Electrónica de Venta');
    expect(x.children.some((c) => c.name === 'ext:UBLExtensions')).toBe(true);
    expect(build().xml).not.toContain('sts:InvoiceControl');
    const ref = 'cac:BillingReference/cac:InvoiceDocumentReference/';
    expect([text(x, ref + 'cbc:ID'), text(x, ref + 'cbc:UUID'), text(x, ref + 'cbc:IssueDate')]).toEqual(['SETP990000015', d.CUFE_OF_ORIGINAL, '2026-12-01']);
    expect(qAll(x, ref + 'cbc:UUID')[0].attrs.schemeName).toBe('CUFE-SHA384');
    expect(text(x, 'cac:DiscrepancyResponse/cbc:ResponseCode')).toBe('1');
    expect(text(x, 'cac:DiscrepancyResponse/cbc:ReferenceID')).toBe('SETP990000015'); // CBF02
    expect(qAll(x, 'cac:PaymentMeans')).toHaveLength(1); // CAN01, rejected by DIAN when missing
    expect(qAll(x, 'cac:CreditNoteLine')).toHaveLength(2);
  });

  it('the CUDE uses the software PIN, not the technical key (anexo 11.4.3), and is the one in the XML', () => {
    const r = build();
    const x = parseXml(r.xml);
    expect(text(x, 'cbc:UUID')).toBe(r.uuid);
    expect(qAll(x, 'cbc:UUID')[0].attrs).toEqual({ schemeID: '2', schemeName: 'CUDE-SHA384' });
    const payable = Number(text(x, 'cac:LegalMonetaryTotal/cbc:PayableAmount'));
    const parts = { documentId: 'NC3', date: '2026-12-12', time: '15:30:10-05:00', lineExtension: 80000, iva: 5700, inc: 0, ica: 0, payable, issuerNit: '99998888', buyerId: '900108281', environment: 2 as const };
    expect(r.uuid).toBe(cude(parts, d.CTX.software.pin));
    expect(payable).toBe(85700);
  });

  it('is deterministic and unsigned', () => {
    expect(build()).toEqual(build());
    expect(build().xml).not.toContain('ds:Signature');
  });

  it('rejects a bad reference or correction concept; a credit note without invoice reference is not built', () => {
    expect(() => build(undefined, { reference: { number: '', cufe: d.CUFE_OF_ORIGINAL, issueDate: '2026-12-01' } })).toThrow(/number/);
    expect(() => build(undefined, { reference: { number: 'A1', cufe: 'abc', issueDate: '2026-12-01' } })).toThrow(/96-hex/);
    expect(() => build(undefined, { reference: { number: 'A1', cufe: d.CUFE_OF_ORIGINAL, issueDate: '01/12/2026' } })).toThrow(/YYYY-MM-DD/);
    expect(() => build(undefined, { discrepancyCode: 9 })).toThrow(/13.2.4/);
    expect(() => build(undefined, { discrepancyDescription: 'corto' })).toThrow(/20-5000/);
  });

  it("differs from DIAN's example CreditNote.xml where the anexo says so", () => {
    const fx = parseXml(readFileSync(join(__dirname, 'fixtures', 'CreditNote.xml'), 'utf8'));
    const ours = parseXml(build().xml);
    for (const p of ['cbc:UBLVersionID', 'cbc:ProfileExecutionID', 'cbc:CreditNoteTypeCode', 'cac:BillingReference/cac:InvoiceDocumentReference/cbc:UUID']) {
      expect([p, text(ours, p)]).toEqual([p, p === 'cac:BillingReference/cac:InvoiceDocumentReference/cbc:UUID' ? d.CUFE_OF_ORIGINAL : text(fx, p)]);
    }
    // CBG: the example's reference carries the same three fields; CustomizationID differs (example "11", legacy; anexo 13.2.5.3 "20").
    expect([text(fx, 'cbc:CustomizationID'), text(ours, 'cbc:CustomizationID')]).toEqual(['11', '20']);
    // The example is in USD with an exchange rate; builders emit COP only (FAD15).
    expect([text(fx, 'cbc:DocumentCurrencyCode'), text(ours, 'cbc:DocumentCurrencyCode')]).toEqual(['USD', 'COP']);
  });
});
