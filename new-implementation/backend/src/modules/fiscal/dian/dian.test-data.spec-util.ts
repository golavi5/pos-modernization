import { X509Certificate } from 'crypto';
import { AddressInfo } from 'net';
import { createServer, IncomingHttpHeaders } from 'http';
import { SignedXml } from 'xml-crypto';
import { validateXML } from 'xmllint-wasm';
import { parseXml } from '../xades/xades.c14n';
import * as c from './dian.constants';

/** Test-only helpers: independent verification of requests, SYNTHETIC responses and a local fake DIAN. */

/** The leaf certificate as sent in the BinarySecurityToken. */
export const tokenCert = (xml: string): X509Certificate =>
  new X509Certificate(
    Buffer.from(
      /<wsse:BinarySecurityToken[^>]*>([^<]+)</.exec(xml)![1],
      'base64',
    ),
  );

/** Full WS-Security verification by xml-crypto with a public certificate (KeyInfo is not trusted). */
export function verifiesWithXmlCrypto(
  xml: string,
  cert: X509Certificate,
): boolean {
  const verifier = new SignedXml({
    idMode: 'wssecurity',
    publicCert: cert.toString(),
    getCertFromKeyInfo: () => null,
  });
  try {
    verifier.loadSignature(
      parseXml(xml).getElementsByTagNameNS(c.NS_DS, 'Signature')[0],
    );
    return verifier.checkSignature(xml);
  } catch {
    return false;
  }
}

/**
 * Exclusive C14N by libxml2 (WASM), independent of xml-crypto. The element is cut out as text and
 * given EVERY namespace of the envelope; exclusive C14N must drop the ones it does not use.
 */
export async function libxmlExcC14n(xml: string, tag: string): Promise<Buffer> {
  const all = new Map(
    [...xml.matchAll(/ xmlns:(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]),
  );
  const namespaces = [...all]
    .map(([p, uri]) => ` xmlns:${p}="${uri}"`)
    .join('');
  const fragment = new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`)
    .exec(xml)![0]
    .replace(/ xmlns:\w+="[^"]*"/g, '');
  const contents = fragment.replace(`<${tag}`, () => `<${tag}${namespaces}`);
  const r = await validateXML({
    xml: [{ fileName: 'd.xml', contents }],
    normalization: 'c14n',
    modifyArguments: (args: string[]) =>
      args.map((a) => (a === '--c14n' ? '--exc-c14n' : a)),
  } as never);
  return Buffer.from(r.normalized.replace(/\n$/, ''), 'utf8');
}

/* SYNTHETIC responses: written here after the shapes of anexo 7.9.3, 7.10.3 and 7.12.3. Not DIAN output. */

export const soap = (body: string): string =>
  `<s:Envelope xmlns:s="${c.NS_SOAP}"><s:Header/><s:Body>${body}</s:Body></s:Envelope>`;

const DATA = 'http://schemas.datacontract.org/2004/07/';

export const uploadResponse = (inner: string): string =>
  soap(
    `<SendTestSetAsyncResponse xmlns="${c.NS_WCF}"><SendTestSetAsyncResult xmlns:b="${DATA}UploadDocumentResponse" ` +
      `xmlns:i="http://www.w3.org/2001/XMLSchema-instance">${inner}</SendTestSetAsyncResult></SendTestSetAsyncResponse>`,
  );

export const ZIP_KEY = '358f9538-1f80-4ed5-a3f6-aaa1ef36bebd';
export const RECEIVED = uploadResponse(
  `<b:ErrorMessageList i:nil="true"/><b:ZipKey>${ZIP_KEY}</b:ZipKey>`,
);
export const UPLOAD_REJECTED = uploadResponse(
  '<b:errorMessageList><b:XmlParamsResponseTrackId><b:processedMessage>SYNTHETIC initial validation error' +
    '</b:processedMessage><b:xmlFileName>fv.xml</b:xmlFileName></b:XmlParamsResponseTrackId></b:errorMessageList>' +
    '<b:zipKey i:nil="true"/>',
);

export interface SyntheticStatus {
  code?: string;
  isValid: boolean;
  description?: string;
  message?: string;
  rules?: string[];
}

const statusFields = (s: SyntheticStatus): string =>
  `<b:ErrorMessage xmlns:c="http://schemas.microsoft.com/2003/10/Serialization/Arrays">` +
  `${(s.rules ?? []).map((r) => `<c:string>${r}</c:string>`).join('')}</b:ErrorMessage>` +
  `<b:IsValid>${s.isValid}</b:IsValid>` +
  (s.code === undefined
    ? '<b:StatusCode i:nil="true"/>'
    : `<b:StatusCode>${s.code}</b:StatusCode>`) +
  `<b:StatusDescription>${s.description ?? ''}</b:StatusDescription><b:StatusMessage>${s.message ?? ''}</b:StatusMessage>` +
  `<b:XmlDocumentKey>abc123</b:XmlDocumentKey><b:XmlFileName>fv.xml</b:XmlFileName>`;

const NS_RESULT = `xmlns:b="${DATA}DianResponse" xmlns:i="http://www.w3.org/2001/XMLSchema-instance"`;

export const zipStatusResponse = (...docs: SyntheticStatus[]): string =>
  soap(
    `<GetStatusZipResponse xmlns="${c.NS_WCF}"><GetStatusZipResult ${NS_RESULT}>` +
      docs
        .map((d) => `<b:DianResponse>${statusFields(d)}</b:DianResponse>`)
        .join('') +
      '</GetStatusZipResult></GetStatusZipResponse>',
  );

export const billSyncResponse = (s: SyntheticStatus): string =>
  soap(
    `<SendBillSyncResponse xmlns="${c.NS_WCF}"><SendBillSyncResult ${NS_RESULT}>${statusFields(s)}</SendBillSyncResult></SendBillSyncResponse>`,
  );

/** The two answers the 2026-11 spike saw while polling a test set (texts from the spike record). */
export const PENDING: SyntheticStatus = {
  isValid: false,
  description: 'Batch en proceso de validación',
};
export const SET_ACCEPTED: SyntheticStatus = {
  code: '2',
  isValid: false,
  description: 'Set de prueba X se encuentra Aceptado',
};
export const REJECTED: SyntheticStatus = {
  code: '99',
  isValid: false,
  description: 'Validación contiene errores en campos mandatorios.',
  rules: [
    'Regla: AA09 Valor del CUFE no está calculado correctamente.',
    'Regla: ZB01 SYNTHETIC',
  ],
};

export const faultResponse = soap(
  '<s:Fault><s:Code><s:Value>s:Sender</s:Value><s:Subcode><s:Value>a:InvalidSecurity</s:Value></s:Subcode></s:Code>' +
    '<s:Reason><s:Text xml:lang="en-US">SYNTHETIC security fault</s:Text></s:Reason></s:Fault>',
);

export interface Received {
  headers: IncomingHttpHeaders;
  body: string;
}

/**
 * A local HTTP server standing in for DIAN. `answer` returning null never replies. `fetch` routes
 * ONLY the given DIAN constant URL to it and fails for anything else, so no test can leave the host.
 */
export async function fakeDian(
  answer: (r: Received) => { status?: number; body: string } | null,
) {
  const received: Received[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      const r = {
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      received.push(r);
      const out = answer(r);
      if (out)
        res
          .writeHead(out.status ?? 200, {
            'Content-Type': 'application/soap+xml',
          })
          .end(out.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const route: typeof fetch = (input, init) => {
    if (input !== c.DIAN_ENDPOINTS.habilitacion)
      return Promise.reject(new Error(`unexpected URL ${String(input)}`));
    return fetch(local, init);
  };
  const close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return { fetch: route, received, close };
}
