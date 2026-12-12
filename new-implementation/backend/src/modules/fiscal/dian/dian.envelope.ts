import { SignedXml } from 'xml-crypto';
import { el, txt, Xml } from '../ubl/ubl.xml';
import { parseXml, sha256B64 } from '../xades/xades.c14n';
import * as c from './dian.constants';
import { DianOperation } from './dian.types';

/**
 * SOAP 1.2 request with WS-Security (anexo 7.5, 7.6, 15.6-15.8): 60 s Timestamp, the leaf
 * certificate as BinarySecurityToken, and an RSA-SHA256 signature over `wsa:To` ONLY, with
 * exclusive C14N and no InclusiveNamespaces prefix list. No key ever reaches this file.
 */

export interface DianRequest {
  operation: DianOperation;
  url: string;
  /** Operation parameters in contract order (anexo 7.9.2, 7.10.2, 7.12.2). */
  params: ReadonlyArray<readonly [string, string]>;
  created: Date;
  /** Unique per request; used to build the wsu:Id values. */
  id: string;
}

export interface PreparedEnvelope {
  /** Canonical SignedInfo: the bytes to sign. */
  signedInfo: Buffer;
  /** The request body, given the base64 RSA-SHA256 signature of `signedInfo`. */
  assemble(signatureB64: string): string;
}

export const actionOf = (operation: DianOperation): string =>
  c.ACTION_BASE + operation;

/** Exclusive C14N of the only element of that name (every namespace it uses is rendered on it). */
export function canonicalElement(
  xml: string,
  namespace: string,
  localName: string,
): Buffer {
  const found = parseXml(xml).getElementsByTagNameNS(namespace, localName);
  if (found.length !== 1) throw new Error(`expected exactly one ${localName}`);
  return Buffer.from(
    new SignedXml().getCanonXml([c.EXC_C14N], found[0]),
    'utf8',
  );
}

const algorithm = (name: string, uri: string): Xml =>
  el(name, { Algorithm: uri });

export function prepareEnvelope(
  request: DianRequest,
  leaf: Buffer,
): PreparedEnvelope {
  const toId = `id-${request.id}`;
  const tokenId = `X509-${request.id}`;
  const expires = new Date(request.created.getTime() + c.TIMESTAMP_TTL_MS);
  const timestamp = el(
    'wsu:Timestamp',
    { 'wsu:Id': `TS-${request.id}` },
    txt('wsu:Created', request.created.toISOString()),
    txt('wsu:Expires', expires.toISOString()),
  );
  const token = txt('wsse:BinarySecurityToken', leaf.toString('base64'), {
    EncodingType: c.BASE64_ENCODING,
    ValueType: c.X509V3,
    'wsu:Id': tokenId,
  });
  const keyInfo = el(
    'ds:KeyInfo',
    undefined,
    el(
      'wsse:SecurityTokenReference',
      undefined,
      el('wsse:Reference', { URI: `#${tokenId}`, ValueType: c.X509V3 }),
    ),
  );
  const body = el(
    `wcf:${request.operation}`,
    undefined,
    ...request.params.map(([name, value]) => txt(`wcf:${name}`, value)),
  );

  const render = (signedInfo: Xml, signatureValue: string): string =>
    el(
      'soap:Envelope',
      { 'xmlns:soap': c.NS_SOAP, 'xmlns:wcf': c.NS_WCF },
      el(
        'soap:Header',
        { 'xmlns:wsa': c.NS_WSA },
        el(
          'wsse:Security',
          { 'xmlns:wsse': c.NS_WSSE, 'xmlns:wsu': c.NS_WSU },
          timestamp,
          token,
          el(
            'ds:Signature',
            { 'xmlns:ds': c.NS_DS },
            signedInfo,
            txt('ds:SignatureValue', signatureValue),
            keyInfo,
          ),
        ),
        txt('wsa:Action', actionOf(request.operation)),
        txt('wsa:To', request.url, { 'xmlns:wsu': c.NS_WSU, 'wsu:Id': toId }),
      ),
      el('soap:Body', undefined, body),
    );

  const digest = sha256B64(canonicalElement(render('', ''), c.NS_WSA, 'To'));
  const signedInfo = el(
    'ds:SignedInfo',
    undefined,
    algorithm('ds:CanonicalizationMethod', c.EXC_C14N),
    algorithm('ds:SignatureMethod', c.RSA_SHA256),
    el(
      'ds:Reference',
      { URI: `#${toId}` },
      el('ds:Transforms', undefined, algorithm('ds:Transform', c.EXC_C14N)),
      algorithm('ds:DigestMethod', c.SHA256),
      txt('ds:DigestValue', digest),
    ),
  );
  return {
    signedInfo: canonicalElement(render(signedInfo, ''), c.NS_DS, 'SignedInfo'),
    assemble: (signatureB64) => render(signedInfo, signatureB64),
  };
}
