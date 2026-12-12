/**
 * SPEC-FISC-004 T-06. Shapes of the DIAN web-service client (anexo tecnico v1.9, section 7).
 * Schema first: the builders, parser and client derive from these. Nothing here is stored or
 * exposed over HTTP; wiring into emission is T-10.
 */

/** The two DIAN environments (anexo 7.9.1 / 7.10.1). */
export type DianServiceEnvironment = 'habilitacion' | 'produccion';

export type DianOperation =
  | 'SendTestSetAsync'
  | 'GetStatusZip'
  | 'SendBillSync';

/** Who is calling and on whose behalf; each request made with it writes one signing-log row. */
export interface DianCallContext {
  companyId: string;
  environment: DianServiceEnvironment;
  /** Goes to `fiscal_signing_log.actor`. */
  actor: string;
  /** Goes to `fiscal_signing_log.document_ref`; default: the ZIP file name or the trackId. */
  documentRef?: string;
}

export interface DianZip {
  /** Anexo 6.5.8 name, e.g. z08001972680002600000001.zip */
  fileName: string;
  content: Buffer;
}

/** HTTP seam for tests. Production uses the defaults: global fetch, the clock, 30 s. */
export interface DianTransport {
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

/** `accepted` and `pending` have narrow definitions: see `outcomeOf` in dian.response.ts. */
export type DianOutcome =
  | 'accepted'
  | 'rejected'
  | 'pending'
  | 'not_found'
  | 'unknown';

/** One DianResponse (GetStatusZip, anexo 7.12.3) or SendBillSyncResult (7.10.3). Raw fields kept. */
export interface DianStatus {
  outcome: DianOutcome;
  statusCode: string | null;
  isValid: boolean | null;
  statusDescription: string | null;
  statusMessage: string | null;
  /** DIAN rule messages; an accepted document may carry "Notificacion" entries (7.12.3 example). */
  errorMessages: string[];
  documentKey: string | null;
  fileName: string | null;
  /** DIAN's ApplicationResponse, base64, as received. */
  applicationResponseBase64: string | null;
}

export interface DianUploadMessage {
  fileName: string | null;
  message: string | null;
}

/** UploadDocumentResponse of SendTestSetAsync (anexo 7.9.3). */
export interface DianUploadResult {
  /** `received`: a ZipKey and no initial-validation messages. It is NOT acceptance. */
  outcome: 'received' | 'rejected' | 'unknown';
  zipKey: string | null;
  messages: DianUploadMessage[];
}
