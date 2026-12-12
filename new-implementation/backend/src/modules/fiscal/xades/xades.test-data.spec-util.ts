import { createHash, verify, X509Certificate } from 'crypto';
import * as forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import { validateXML } from 'xmllint-wasm';
import { parseP12 } from '../custody/p12-parser';
import { SigningService } from '../custody/signing.service';
import { SigningAuthorization } from '../custody/signing.types';
import { parseXml } from './xades.c14n';

/** Test-only helpers: a throwaway 3-certificate PKCS#12, a real SigningService over fake storage, and verifiers. */

export const PASS = 'test-passphrase-0123';
export const AUTH: SigningAuthorization = { authorizationId: 'sale-7', actor: 'system:pos', kind: 'system' };
export const COMPANY = '22222222-2222-4222-8222-222222222222';

/** Leaf <- intermediate <- root, generated in memory (DIAN DC25 expects at least three certificates). */
export function makeChainP12(passphrase = PASS): Buffer {
  const make = (cn: string, serial: string, issuer?: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey }) => {
    const keys = forge.pki.rsa.generateKeyPair(1024);
    const cert = forge.pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = serial;
    cert.validity.notBefore = new Date(Date.now() - 86400000);
    cert.validity.notAfter = new Date(Date.now() + 365 * 86400000);
    const attrs = [
      { shortName: 'C', value: 'CO' },
      { shortName: 'O', value: 'Test, Org & "SCD"' },
      { shortName: 'CN', value: cn },
      { name: 'emailAddress', value: 'ca@example.test', valueTagClass: forge.asn1.Type.IA5STRING as unknown as forge.asn1.Class },
    ];
    cert.setSubject(attrs);
    cert.setIssuer(issuer ? issuer.cert.subject.attributes : attrs);
    cert.sign(issuer ? issuer.key : keys.privateKey, forge.md.sha256.create());
    return { cert, key: keys.privateKey };
  };
  const root = make('TEST ROOT', '01');
  const ca = make('TEST CA', '02', root);
  const leaf = make('TEST LEAF', '0a1b2c3d4e5f60718293', ca);
  const p12 = forge.pkcs12.toPkcs12Asn1(leaf.key, [leaf.cert, ca.cert, root.cert], passphrase, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}

/** The real SigningService over in-memory custody and log, so only storage is faked. */
export function fakeSigning(p12: Buffer) {
  const rows: Array<Record<string, string>> = [];
  const custody = {
    describe: async () => ({ ...parseP12(p12, PASS), status: 'active' }),
    unseal: async () => ({ p12: Buffer.from(p12), passphrase: PASS }),
  };
  const log = { insert: async (row: Record<string, string>) => void rows.push(row) };
  return { signing: new SigningService(custody as never, log as never), rows };
}

export const certsIn = (xml: string): X509Certificate[] =>
  [...xml.matchAll(/<ds:X509Certificate>([^<]+)</g)].map((m) => new X509Certificate(Buffer.from(m[1], 'base64')));

/** xml-crypto verification of all references and SignedInfo with the given certificate (KeyInfo is not trusted). */
export function checkWithXmlCrypto(xml: string, cert: X509Certificate): boolean {
  const verifier = new SignedXml({ publicCert: cert.toString(), getCertFromKeyInfo: () => null });
  try {
    verifier.loadSignature(parseXml(xml).getElementsByTagName('ds:Signature')[0]);
    return verifier.checkSignature(xml);
  } catch {
    return false;
  }
}

/** Canonical XML 1.0 by libxml2 (WASM), independent of xml-crypto. */
export async function libxmlC14n(xml: string): Promise<Buffer> {
  const r = await validateXML({ xml: [{ fileName: 'd.xml', contents: xml }], normalization: 'c14n' } as never);
  return Buffer.from(r.normalized.replace(/\n$/, ''), 'utf8'); // xmllint ends its output with a newline
}

/**
 * Cuts `tag` out of the signed document and gives it the namespace declarations of the root (all it
 * inherits), which is exactly what inclusive C14N renders on a subtree apex. No xml-crypto involved.
 */
export function standaloneFragment(xml: string, tag: string): string {
  const root = /<(?:Invoice|CreditNote)\b[^>]*>/.exec(xml)![0];
  const namespaces = [...root.matchAll(/ xmlns(?::\w+)?="[^"]*"/g)].map((m) => m[0]).join('');
  const fragment = new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`).exec(xml)![0];
  return fragment.replace(`<${tag}`, () => `<${tag}${namespaces}`);
}

export const digestValues = (xml: string): string[] =>
  [...xml.slice(xml.indexOf('<ds:SignedInfo>'), xml.indexOf('</ds:SignedInfo>')).matchAll(/<ds:DigestValue>([^<]+)</g)].map((m) => m[1]);

export const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('base64');

export const rsaVerify = (data: Buffer, xml: string, cert: X509Certificate): boolean =>
  verify('sha256', data, cert.publicKey, Buffer.from(/<ds:SignatureValue[^>]*>([^<]+)</.exec(xml)![1], 'base64'));
