import { parseXml } from '../xades/xades.c14n';
import { NS_SOAP } from './dian.constants';
import { DianFaultError, DianTransportError } from './dian.errors';
import {
  DianOperation,
  DianOutcome,
  DianStatus,
  DianUploadResult,
} from './dian.types';

/**
 * Response parsing (anexo 7.9.3, 7.10.3, 7.12.3). Elements are matched by local name, ignoring
 * case: the anexo itself writes `ZipKey`/`zipKey` and `ErrorMessageList`/`errorMessageList`.
 * `parseXml` refuses DTD and entity declarations.
 */

const elements = (parent: Element): Element[] =>
  Array.from(parent.childNodes).filter((n): n is Element => n.nodeType === 1);

const children = (parent: Element | undefined, name: string): Element[] =>
  parent
    ? elements(parent).filter(
        (e) => e.localName.toLowerCase() === name.toLowerCase(),
      )
    : [];

const child = (
  parent: Element | undefined,
  name: string,
): Element | undefined => children(parent, name)[0];

/** Text of a child element; null when absent, empty or i:nil. */
const text = (parent: Element | undefined, name: string): string | null =>
  child(parent, name)?.textContent?.trim() || null;

const short = (s: string | null): string => (s ?? 'unknown').slice(0, 500);

function fault(node: Element, httpStatus: number): DianFaultError {
  const code = child(node, 'Code');
  const sub = text(child(code, 'Subcode'), 'Value');
  const codeText =
    [text(code, 'Value'), sub].filter(Boolean).join(' ') || 'unknown';
  return new DianFaultError(
    short(codeText),
    short(text(child(node, 'Reason'), 'Text')),
    httpStatus,
  );
}

/**
 * The `<Operation>Result` element of a response. A SOAP fault wins over the HTTP status (SOAP 1.2
 * sends faults with 4xx/5xx); any other non-2xx or unexpected body is a transport error.
 */
export function resultElement(
  body: string,
  httpStatus: number,
  operation: DianOperation,
): Element {
  const ok = httpStatus >= 200 && httpStatus < 300;
  const unexpected = (): DianTransportError =>
    ok
      ? new DianTransportError(
          'response',
          `DIAN ${operation}: unexpected response body`,
          httpStatus,
        )
      : new DianTransportError(
          'http',
          `DIAN ${operation}: HTTP ${httpStatus}`,
          httpStatus,
        );
  let root: Element;
  try {
    root = parseXml(body).documentElement;
  } catch {
    throw unexpected();
  }
  if (root?.localName !== 'Envelope' || root.namespaceURI !== NS_SOAP)
    throw unexpected();
  const soapBody = child(root, 'Body');
  const failed = child(soapBody, 'Fault');
  if (failed) throw fault(failed, httpStatus);
  const result = child(
    child(soapBody, `${operation}Response`),
    `${operation}Result`,
  );
  if (!ok || !result) throw unexpected();
  return result;
}

/**
 * What a status means. Do NOT read `IsValid` alone: in the 2026-11 spike it stayed false while the
 * test set was accepted.
 *  - accepted: StatusCode 00 "Procesado Correctamente" (anexo 7.12.3), or StatusCode 2 with the text
 *    "se encuentra Aceptado" (observed in the spike, not in the anexo). That text is about the TEST
 *    SET. VERIFY: whether a set already accepted answers it without validating the new document; the
 *    per-document result is read in the DIAN portal.
 *  - rejected: StatusCode 99, errors in mandatory fields (7.10.3, 7.12.3), or StatusCode 2 with
 *    "no se encuentra registrado" (seen 2026-12 for an already completed test set; terminal).
 *  - not_found: 66 (NSU) or 90 (TrackId) (same tables).
 *  - pending: the text "en proceso de validacion" (spike; its StatusCode was not recorded).
 *  - unknown: anything else. VERIFY the codes of a rejected test set when one is seen.
 */
export function outcomeOf(
  statusCode: string | null,
  texts: string,
): DianOutcome {
  if (statusCode === '00') return 'accepted';
  if (statusCode === '2' && /(?<!no )se encuentra aceptado/i.test(texts))
    return 'accepted';
  if (statusCode === '99') return 'rejected';
  if (statusCode === '2' && /no se encuentra registrado/i.test(texts))
    return 'rejected';
  if (statusCode === '66' || statusCode === '90') return 'not_found';
  if (/en proceso de validaci[oó]n/i.test(texts)) return 'pending';
  return 'unknown';
}

export function parseStatus(node: Element): DianStatus {
  const statusCode = text(node, 'StatusCode');
  const statusDescription = text(node, 'StatusDescription');
  const statusMessage = text(node, 'StatusMessage');
  const isValid = text(node, 'IsValid');
  const list = child(node, 'ErrorMessage');
  return {
    outcome: outcomeOf(
      statusCode,
      `${statusDescription ?? ''} ${statusMessage ?? ''}`,
    ),
    statusCode,
    isValid: isValid === null ? null : isValid.toLowerCase() === 'true',
    statusDescription,
    statusMessage,
    errorMessages: (list ? elements(list) : [])
      .map((e) => e.textContent?.trim() ?? '')
      .filter(Boolean),
    documentKey: text(node, 'XmlDocumentKey'),
    fileName: text(node, 'XmlFileName'),
    applicationResponseBase64: text(node, 'XmlBase64Bytes'),
  };
}

/** GetStatusZip: one DianResponse per document of the ZIP (7.12.3). */
export function parseZipStatus(result: Element): DianStatus[] {
  const found = children(result, 'DianResponse');
  if (!found.length)
    throw new DianTransportError(
      'response',
      'DIAN GetStatusZip: no DianResponse in the answer',
    );
  return found.map(parseStatus);
}

export function parseUpload(result: Element): DianUploadResult {
  const list = child(result, 'ErrorMessageList');
  const messages = (list ? elements(list) : []).map((e) => ({
    fileName: text(e, 'XmlFileName'),
    message: text(e, 'ProcessedMessage'),
  }));
  const zipKey = text(result, 'ZipKey');
  const outcome = messages.length
    ? 'rejected'
    : zipKey
      ? 'received'
      : 'unknown';
  return { outcome, zipKey, messages };
}
