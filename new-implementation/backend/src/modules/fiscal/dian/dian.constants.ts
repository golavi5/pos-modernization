import { DianServiceEnvironment } from './dian.types';

/** DIAN and protocol literals of the web-service client. Each cites where it comes from. */

/**
 * VERIFY before any real send: anexo v1.9 and the toolbox do NOT print these URLs. Anexo 15.5 says
 * the WS URL is shown in the participant catalogue of each environment. What the anexo does show:
 * the service name `WcfDianCustomerServices.svc` (15.8 screenshots, on an old sandbox host) and the
 * domains `vpfe.dian.gov.co` / `catalogo-vpfe-hab.dian.gov.co` (QR URLs, 11.7). The two URLs below
 * are composed from that, not copied from a DIAN text.
 */
export const DIAN_ENDPOINTS: Readonly<Record<DianServiceEnvironment, string>> =
  {
    habilitacion: 'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc',
    produccion: 'https://vpfe.dian.gov.co/WcfDianCustomerServices.svc',
  };

/** Anexo 7.6 envelope and 7.9.2 request example. */
export const NS_SOAP = 'http://www.w3.org/2003/05/soap-envelope';
export const NS_WCF = 'http://wcf.dian.colombia';
/** Anexo 7.6 header; 15.6 screenshot "Parts". */
export const NS_WSA = 'http://www.w3.org/2005/08/addressing';
/** Anexo 7.11.2 request example. */
export const NS_WSSE =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';
export const NS_WSU =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd';
export const NS_DS = 'http://www.w3.org/2000/09/xmldsig#';

/**
 * Anexo 15.8 screenshot (Action field) and the `<a:Action>` of the response examples of 7.9.3,
 * 7.10.3 and 7.12.3 (there with the suffix `Response`).
 */
export const ACTION_BASE = 'http://wcf.dian.colombia/IWcfDianCustomerServices/';

/** Anexo 15.6 screenshot "Configurar WS-Security Signature". */
export const EXC_C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
export const RSA_SHA256 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
export const SHA256 = 'http://www.w3.org/2001/04/xmlenc#sha256';

/**
 * OASIS WS-Security URIs for the "X.509 Certificate Token Profile" that anexo 7.5 requires; the
 * anexo does not print them. The 2026-11 spike was accepted with this profile.
 */
export const BASE64_ENCODING =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary';
export const X509V3 =
  'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-x509-token-profile-1.0#X509v3';

/** Anexo 15.7 screenshot: Time To Live 60000 ms, millisecond precision. */
export const TIMESTAMP_TTL_MS = 60_000;

/** Not a DIAN value: our bound on one HTTP exchange (SendBillSync validates inside it, anexo 7.2). */
export const DEFAULT_TIMEOUT_MS = 30_000;
