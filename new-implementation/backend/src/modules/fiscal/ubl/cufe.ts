import { createHash } from 'crypto';
import { truncated2 } from './ubl.format';

/** Inputs of the CUFE/CUDE composition (anexo 11.2 / 11.4.3), already totalled by the builder. */
export interface UuidParts {
  /** NumFac: prefix concatenated with the number (cbc:ID). */
  documentId: string;
  /** FecFac, YYYY-MM-DD (cbc:IssueDate). */
  date: string;
  /** HorFac with GMT offset, e.g. 10:53:10-05:00 (cbc:IssueTime). */
  time: string;
  /** ValFac: LegalMonetaryTotal/LineExtensionAmount. */
  lineExtension: number;
  /** ValImp1 (IVA, scheme 01), ValImp2 (INC, 04), ValImp3 (ICA, 03); 0 when not referenced. */
  iva: number;
  inc: number;
  ica: number;
  /** ValTot: LegalMonetaryTotal/PayableAmount. */
  payable: number;
  /** NitFE / NumAdq: NIT of issuer and buyer id, no dots, no hyphens, no DV. */
  issuerNit: string;
  buyerId: string;
  /** TipoAmbiente: cbc:ProfileExecutionID. */
  environment: 1 | 2;
}

const sha384 = (s: string): string => createHash('sha384').update(s, 'utf8').digest('hex');

/**
 * The string hashed by 11.2 and 11.4.3, before the secret:
 * NumFac+FecFac+HorFac+ValFac+'01'+ValImp1+'04'+ValImp2+'03'+ValImp3+ValTot+NitFE+NumAdq.
 * Amounts are truncated to two decimals (11.2).
 */
function body(p: UuidParts): string {
  return (
    p.documentId + p.date + p.time + truncated2(p.lineExtension) +
    '01' + truncated2(p.iva) + '04' + truncated2(p.inc) + '03' + truncated2(p.ica) +
    truncated2(p.payable) + p.issuerNit + p.buyerId
  );
}

/** CUFE of a factura de venta (anexo 11.2): SHA-384(body + ClTec + TipoAmbiente). */
export const cufe = (p: UuidParts, technicalKey: string): string => sha384(body(p) + technicalKey + p.environment);

/**
 * CUDE of a nota credito (anexo 11.4.3): same layout, but the software PIN replaces ClTec
 * (SHA-384(body + Software-PIN + TipoAmbiente)).
 */
export const cude = (p: UuidParts, softwarePin: string): string => sha384(body(p) + softwarePin + p.environment);

/**
 * SoftwareSecurityCode (anexo 11.8): SHA-384(Id Software + Pin + NroDocumento), where
 * NroDocumento is the cbc:ID of the document (prefix + number).
 */
export const softwareSecurityCode = (softwareId: string, pin: string, documentId: string): string =>
  sha384(softwareId + pin + documentId);
