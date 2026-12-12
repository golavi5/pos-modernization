import { cude, cufe, softwareSecurityCode, UuidParts } from './cufe';
import { QR_URL } from './ubl.constants';
import { colombiaStamp } from './ubl.format';
import { Totals } from './ubl.totals';
import { DianIssuerContext, UblPayment } from './ubl.types';
import { el, txt, Xml } from './ubl.xml';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function assertDate(value: string, what: string): void {
  if (!DATE.test(value) || Number.isNaN(Date.parse(value))) throw new Error(`UBL ${what} must be YYYY-MM-DD, got "${value}"`);
}

/** FAD05/CAD05: prefix + number, 1-20 chars, letters and digits only (no spaces or hyphens). */
export function documentId(prefix: string, number: number): string {
  const id = `${prefix}${number}`;
  if (!Number.isInteger(number) || number < 1 || !/^[A-Za-z0-9]{1,20}$/.test(id)) {
    throw new Error(`UBL document id "${id}" must be 1-20 letters/digits (FAD05)`);
  }
  return id;
}

export interface Identity {
  uuid: string;
  securityCode: string;
  qrUrl: string;
  parts: UuidParts;
}

/** Computes CUFE (invoice) or CUDE (credit note), SoftwareSecurityCode and the QR URL from one totals object. */
export function identify(
  kind: 'invoice' | 'credit_note',
  id: string,
  ctx: DianIssuerContext,
  totals: Totals,
  buyerId: string,
  stamp: { date: string; time: string },
): Identity {
  const parts: UuidParts = {
    documentId: id,
    date: stamp.date,
    time: stamp.time,
    lineExtension: totals.lineExtension,
    iva: totals.iva,
    // Only IVA (01) is built; INC (04) and ICA (03) are "not referenced" -> 0.00 (anexo 11.2).
    inc: 0,
    ica: 0,
    payable: totals.payable,
    issuerNit: ctx.nit,
    buyerId,
    environment: ctx.environment,
  };
  const uuid = kind === 'invoice' ? cufe(parts, ctx.technicalKey) : cude(parts, ctx.software.pin);
  return {
    uuid,
    securityCode: softwareSecurityCode(ctx.software.id, ctx.software.pin, id),
    qrUrl: QR_URL[ctx.environment] + uuid,
    parts,
  };
}

export { colombiaStamp };

/** FAN01-FAN05. VERIFY: only one PaymentMeans block; DIAN allows 1..N. */
export function paymentMeans(p: UblPayment): Xml {
  if (p.form === 2 && !p.dueDate) throw new Error('UBL credit sale needs payment.dueDate (FAN04)');
  if (p.dueDate) assertDate(p.dueDate, 'payment.dueDate');
  return el(
    'cac:PaymentMeans',
    undefined,
    txt('cbc:ID', String(p.form)),
    txt('cbc:PaymentMeansCode', p.meansCode),
    p.dueDate && txt('cbc:PaymentDueDate', p.dueDate),
  );
}
