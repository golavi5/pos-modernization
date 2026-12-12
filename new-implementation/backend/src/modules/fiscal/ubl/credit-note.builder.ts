import { CreditNoteDocument } from '../emission/emission.types';
import { documentId, assertDate, colombiaStamp, identify, paymentMeans } from './ubl.common';
import {
  CREDIT_NOTE_CONCEPTS, CURRENCY, CUSTOMIZATION_CREDIT_NOTE, NS, PROFILE_CREDIT_NOTE, SCHEME_CUDE, SCHEME_CUFE,
  TYPE_CREDIT_NOTE, UBL_VERSION,
} from './ubl.constants';
import { dianExtensions, rootAttrs } from './ubl.extensions';
import { headerTaxTotals, line, monetaryTotal } from './ubl.lines';
import { customerParty, supplierParty } from './ubl.parties';
import { computeTotals } from './ubl.totals';
import { DianIssuerContext, UblBuildResult, UblDocumentExtras } from './ubl.types';
import { el, txt } from './ubl.xml';

/** CBG01-CBG06 + CBF01-CBF04: validates the reference and the correction concept. */
function checkReference(d: CreditNoteDocument): void {
  const r = d.reference;
  if (!r.number) throw new Error('UBL credit note needs the number of the referenced invoice (CBG03)');
  if (!/^[0-9a-f]{96}$/i.test(r.cufe)) throw new Error('UBL credit note reference.cufe must be a 96-hex SHA-384 CUFE (CBG04)');
  assertDate(r.issueDate, 'reference.issueDate');
  // VERIFY: discrepancyCode is the provider-era numeric code; DIAN's list 13.2.4 is 1-6 and is assumed to coincide.
  if (!(CREDIT_NOTE_CONCEPTS as readonly number[]).includes(d.discrepancyCode)) {
    throw new Error(`UBL credit note discrepancyCode ${d.discrepancyCode} is not in DIAN table 13.2.4 (1-6)`);
  }
  if (d.discrepancyDescription.length < 20 || d.discrepancyDescription.length > 5000) {
    throw new Error('UBL credit note discrepancyDescription must be 20-5000 characters (CBF04)');
  }
}

/**
 * Builds the UNSIGNED UBL 2.1 CreditNote (nota credito, type 91, operation 20: it references an
 * invoice) of anexo 6.2, with its CUDE (anexo 11.4.3; the software PIN replaces ClTec). `now` is
 * the transmission moment. A credit note without invoice reference (operation 22) is not built:
 * CreditNoteDocument.reference is required. Nothing is signed or sent.
 */
export function buildCreditNoteXml(doc: CreditNoteDocument, ctx: DianIssuerContext, extras: UblDocumentExtras, now: Date): UblBuildResult {
  checkReference(doc);
  const stamp = colombiaStamp(now);
  const id = documentId(doc.prefix, doc.number);
  const totals = computeTotals(doc.lines);
  const buyer = customerParty(extras.buyer);
  const ident = identify('credit_note', id, ctx, totals, buyer.id, stamp);
  const notes = [doc.headNote, doc.footNote].filter((n): n is string => !!n).map((n) => txt('cbc:Note', n));

  const xml = el(
    'CreditNote',
    rootAttrs(NS.creditNote),
    dianExtensions(ctx, { withInvoiceControl: false, securityCode: ident.securityCode, qrUrl: ident.qrUrl }),
    txt('cbc:UBLVersionID', UBL_VERSION),
    txt('cbc:CustomizationID', CUSTOMIZATION_CREDIT_NOTE),
    txt('cbc:ProfileID', PROFILE_CREDIT_NOTE),
    txt('cbc:ProfileExecutionID', String(ctx.environment)),
    txt('cbc:ID', id),
    txt('cbc:UUID', ident.uuid, { schemeID: String(ctx.environment), schemeName: SCHEME_CUDE }),
    txt('cbc:IssueDate', stamp.date),
    txt('cbc:IssueTime', stamp.time),
    txt('cbc:CreditNoteTypeCode', TYPE_CREDIT_NOTE),
    ...notes,
    txt('cbc:DocumentCurrencyCode', CURRENCY),
    txt('cbc:LineCountNumeric', String(totals.lines.length)),
    el(
      'cac:DiscrepancyResponse',
      undefined,
      // CBF02: DIAN notifies when the referenced invoice number is missing; its CreditNote example puts it here
      // (the anexo table types the field 1..4, which an invoice number does not fit).
      txt('cbc:ReferenceID', doc.reference.number),
      txt('cbc:ResponseCode', String(doc.discrepancyCode)),
      txt('cbc:Description', doc.discrepancyDescription),
    ),
    el(
      'cac:BillingReference',
      undefined,
      el(
        'cac:InvoiceDocumentReference',
        undefined,
        txt('cbc:ID', doc.reference.number),
        txt('cbc:UUID', doc.reference.cufe.toLowerCase(), { schemeName: SCHEME_CUFE }),
        txt('cbc:IssueDate', doc.reference.issueDate),
      ),
    ),
    supplierParty(ctx, doc.prefix),
    buyer.xml,
    paymentMeans(extras.payment), // CAN01: 1..N; DIAN rejects a credit note without it
    ...headerTaxTotals(totals),
    monetaryTotal(totals),
    ...totals.lines.map((l) => line('cac:CreditNoteLine', l)),
  );
  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>${xml}`,
    uuid: ident.uuid,
    uuidAlgorithm: SCHEME_CUDE,
    softwareSecurityCode: ident.securityCode,
    documentId: id,
    issueDate: stamp.date,
    issueTime: stamp.time,
    qrUrl: ident.qrUrl,
  };
}
