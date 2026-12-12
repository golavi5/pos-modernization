import { CreditNoteDocument, InvoiceDocument } from '../emission/emission.types';

/**
 * Input and output shapes of the UBL 2.1 builders (SPEC-FISC-004 T-04). Schema first:
 * everything here is a DIAN code-list value or a plain datum the builder cannot invent.
 * Nothing in this module is stored, signed or sent; the builders are pure functions.
 */

/** cbc:ProfileExecutionID / UUID@schemeID (anexo 13.2, table 13.1.1): 1 produccion, 2 pruebas. */
export type DianEnvironment = 1 | 2;

/** A DIAN postal address (anexo FAJ08-FAJ17). Codes are the DIAN lists 13.4.x, not provider ids. */
export interface DianAddress {
  /** Municipality code, 5 digits (13.4.3). */
  municipalityCode: string;
  cityName: string;
  /** Department name and code (13.4.2). */
  departmentName: string;
  departmentCode: string;
  line: string;
  postalZone?: string;
}

/**
 * Everything about the issuer and its authorisations that the builder cannot invent.
 * Passed per call; stored nowhere (storage and its wizard are T-09).
 */
export interface DianIssuerContext {
  environment: DianEnvironment;
  /** Issuer NIT without DV, and its DV (anexo FAJ21/FAJ24). */
  nit: string;
  dv: string;
  /** Legal name (RegistrationName) and trade name (PartyName). */
  legalName: string;
  tradeName: string;
  /** 13.2.3: 1 persona juridica, 2 persona natural. */
  organizationType: 1 | 2;
  /** 13.2.6.1 responsibilities, e.g. ['O-48']; joined with ';' (FAJ26). */
  responsibilities: string[];
  /** 13.2.6.2: '01' IVA or '04' INC for the issuer (FAJ40). */
  taxScheme: { id: '01' | '04'; name: string };
  address: DianAddress;
  /** Software enabled in the DIAN catalogue (anexo FAB19-FAB27). */
  software: { providerNit: string; providerDv: string; id: string; pin: string };
  /** Technical key of the numbering range (ClTec, anexo 11.6). Secret: never logged. */
  technicalKey: string;
  /** Numbering authorisation (anexo FAB04-FAB12); invoices only. */
  numbering: { resolution: string; startDate: string; endDate: string; prefix: string; from: number; to: number };
}

/** Identified buyer in DIAN codes. `null` buyer in the extras = consumidor final (anexo FAK). */
export interface UblBuyer {
  /** 13.2.3: 1 persona juridica, 2 persona natural. */
  organizationType: 1 | 2;
  /** 13.2.1 document type, e.g. '31' NIT, '13' cedula. */
  documentType: string;
  identification: string;
  /** DV, only when documentType is '31'. */
  dv?: string;
  name: string;
  /** 13.2.6.1 responsibilities (FAK26). */
  responsibilities: string[];
  /** 13.2.6.2 tax scheme: '01', '04', 'ZA' or 'ZZ'. */
  taxScheme: { id: '01' | '04' | 'ZA' | 'ZZ'; name: string };
  address?: DianAddress;
}

/** Payment data the existing emission types do not carry (anexo FAN02-FAN05). */
export interface UblPayment {
  /** 13.3.4.1: 1 contado, 2 credito. */
  form: 1 | 2;
  /** 13.3.4.2 payment means code, e.g. '10' efectivo. */
  meansCode: string;
  /** Required when form is 2 (FAN04). YYYY-MM-DD. */
  dueDate?: string;
}

/** What the document types do not carry: buyer in DIAN codes and payment. */
export interface UblDocumentExtras {
  buyer: UblBuyer | null;
  payment: UblPayment;
}

export type UblInvoiceInput = InvoiceDocument;
export type UblCreditNoteInput = CreditNoteDocument;

/** Placeholder for the XAdES signature (anexo FAB01/FAC01): replaced verbatim by T-05. */
export const SIGNATURE_SLOT = '<ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension>';

export interface UblBuildResult {
  /** UNSIGNED document; contains SIGNATURE_SLOT exactly once. */
  xml: string;
  /** CUFE (invoice) or CUDE (credit note): lowercase hex SHA-384, 96 chars. */
  uuid: string;
  uuidAlgorithm: 'CUFE-SHA384' | 'CUDE-SHA384';
  softwareSecurityCode: string;
  /** Number as written in cbc:ID: prefix + number. */
  documentId: string;
  /** Moment stamped on the document, Colombia time (anexo FAD09/FAD10). */
  issueDate: string;
  issueTime: string;
  /** QR URL placed in sts:QRCode (anexo 11.7.1). */
  qrUrl: string;
}
