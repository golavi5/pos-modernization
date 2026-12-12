import { InvoiceDocument } from '../emission/emission.types';
import { documentId, assertDate, colombiaStamp, identify, paymentMeans } from './ubl.common';
import {
  CURRENCY, CUSTOMIZATION_INVOICE, PROFILE_INVOICE, NS, SCHEME_CUFE, TYPE_INVOICE, UBL_VERSION,
} from './ubl.constants';
import { dianExtensions, rootAttrs } from './ubl.extensions';
import { headerTaxTotals, line, monetaryTotal } from './ubl.lines';
import { customerParty, supplierParty } from './ubl.parties';
import { computeTotals } from './ubl.totals';
import { DianIssuerContext, UblBuildResult, UblDocumentExtras } from './ubl.types';
import { el, txt } from './ubl.xml';

/** FAD13: cbc:Note 1-500 characters. */
const notes = (d: InvoiceDocument): string[] =>
  [d.headNote, d.footNote].filter((n): n is string => !!n).map((n) => {
    if (n.length > 500) throw new Error('UBL invoice note exceeds 500 characters (FAD13)');
    return txt('cbc:Note', n);
  });

/**
 * Builds the UNSIGNED UBL 2.1 Invoice (factura electronica de venta, type 01) of anexo 6.1,
 * with its CUFE (anexo 11.2). `now` is the transmission moment stamped on the document
 * (FAD09/FAD10). Pure: same input and `now` give the same XML. Nothing is signed or sent.
 */
export function buildInvoiceXml(doc: InvoiceDocument, ctx: DianIssuerContext, extras: UblDocumentExtras, now: Date): UblBuildResult {
  const n = ctx.numbering;
  if (doc.prefix !== n.prefix) throw new Error(`UBL invoice prefix "${doc.prefix}" differs from the authorised prefix "${n.prefix}"`);
  // FAD05 rejects a number outside the authorised range; FAB07/FAB08 reject a date outside the authorisation period.
  if (doc.number < n.from || doc.number > n.to) throw new Error(`UBL invoice number ${doc.number} is outside ${n.from}-${n.to} (FAD05)`);
  assertDate(n.startDate, 'numbering.startDate');
  assertDate(n.endDate, 'numbering.endDate');
  const stamp = colombiaStamp(now);
  if (stamp.date < n.startDate || stamp.date > n.endDate) throw new Error('UBL invoice date is outside the numbering authorisation period (FAB07/FAB08)');

  const id = documentId(doc.prefix, doc.number);
  const totals = computeTotals(doc.lines);
  const buyer = customerParty(extras.buyer);
  const ident = identify('invoice', id, ctx, totals, buyer.id, stamp);

  const xml = el(
    'Invoice',
    rootAttrs(NS.invoice),
    dianExtensions(ctx, { withInvoiceControl: true, securityCode: ident.securityCode, qrUrl: ident.qrUrl }),
    txt('cbc:UBLVersionID', UBL_VERSION),
    txt('cbc:CustomizationID', CUSTOMIZATION_INVOICE),
    txt('cbc:ProfileID', PROFILE_INVOICE),
    txt('cbc:ProfileExecutionID', String(ctx.environment)),
    txt('cbc:ID', id),
    txt('cbc:UUID', ident.uuid, { schemeID: String(ctx.environment), schemeName: SCHEME_CUFE }),
    txt('cbc:IssueDate', stamp.date),
    txt('cbc:IssueTime', stamp.time),
    txt('cbc:InvoiceTypeCode', TYPE_INVOICE),
    ...notes(doc),
    txt('cbc:DocumentCurrencyCode', CURRENCY),
    txt('cbc:LineCountNumeric', String(totals.lines.length)),
    supplierParty(ctx, doc.prefix),
    buyer.xml,
    paymentMeans(extras.payment),
    ...headerTaxTotals(totals),
    monetaryTotal(totals),
    ...totals.lines.map((l) => line('cac:InvoiceLine', l)),
  );
  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="no"?>${xml}`,
    uuid: ident.uuid,
    uuidAlgorithm: SCHEME_CUFE,
    softwareSecurityCode: ident.securityCode,
    documentId: id,
    issueDate: stamp.date,
    issueTime: stamp.time,
    qrUrl: ident.qrUrl,
  };
}
