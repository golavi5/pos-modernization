import * as forge from 'node-forge';
import { createHash } from 'crypto';
import { ChainCertificate } from './xades.types';

/**
 * Public data of the chain SigningService returns (DER, leaf first): digest, issuer name and serial for
 * SigningCertificate (anexo 6.5.10 DC26-DC39). Parses certificates only; no key or p12 ever reaches here.
 */

/** RFC 4514 attribute types written by name; anything else is written as OID=#hex(DER), as DIAN's example does for e-mail. */
const NAMED = new Set(['CN', 'L', 'ST', 'O', 'OU', 'C', 'STREET', 'DC', 'UID']);

const escapeValue = (v: string): string =>
  v.replace(/[,+"\\<>;]/g, '\\$&').replace(/^([ #])/, '\\$1').replace(/ $/, '\\ ');

function attribute(a: forge.pki.CertificateField): string {
  if (a.shortName && NAMED.has(a.shortName)) return `${a.shortName}=${escapeValue(String(a.value))}`;
  const value = forge.asn1.create(forge.asn1.Class.UNIVERSAL, a.valueTagClass as number, false, String(a.value));
  return `${a.type}=#${forge.util.bytesToHex(forge.asn1.toDer(value).getBytes())}`;
}

/** Most specific RDN first (RFC 4514 reverses the order the certificate encodes). */
export const distinguishedName = (attrs: forge.pki.CertificateField[]): string => [...attrs].reverse().map(attribute).join(',');

export function describeChain(chain: Buffer[]): ChainCertificate[] {
  return chain.map((der) => {
    const cert = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.createBuffer(der.toString('binary'))));
    return {
      base64: der.toString('base64'),
      digestB64: createHash('sha256').update(der).digest('base64'),
      issuerName: distinguishedName(cert.issuer.attributes),
      serialNumber: BigInt(`0x${cert.serialNumber}`).toString(10),
    };
  });
}
