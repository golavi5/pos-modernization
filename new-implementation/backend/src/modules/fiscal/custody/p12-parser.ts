import { BadRequestException } from '@nestjs/common';
import * as forge from 'node-forge';
import { CertificateMetadata } from './certificate.types';

const subjectOf = (cert: forge.pki.Certificate): string =>
  cert.subject.attributes.map((a) => `${a.shortName ?? a.name}=${a.value}`).join(', ');

const fingerprintOf = (cert: forge.pki.Certificate): string =>
  forge.md.sha256.create().update(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()).digest().toHex();

/**
 * Parses a PKCS#12 and returns the metadata of the leaf certificate (the one whose public key matches
 * the private key). Errors are fixed messages: neither the passphrase nor file contents are echoed.
 */
export function parseP12(p12: Buffer, passphrase: string, now = new Date()): CertificateMetadata {
  let p12Obj: forge.pkcs12.Pkcs12Pfx;
  try {
    p12Obj = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(p12.toString('binary'))), false, passphrase);
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/MAC|password|decrypt|padding/i.test(msg)) throw new BadRequestException('Wrong certificate passphrase');
    throw new BadRequestException('The file is not a readable PKCS#12 (.p12/.pfx) certificate');
  }
  const keyBags = [
    ...(p12Obj.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12Obj.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const key = keyBags.map((b) => b.key as forge.pki.rsa.PrivateKey | undefined).find((k) => k && k.n);
  if (!key) throw new BadRequestException('The file contains no RSA private key');
  const certs = (p12Obj.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((b) => b.cert as forge.pki.Certificate | undefined)
    .filter((c): c is forge.pki.Certificate => !!c);
  const leaf = certs.find((c) => {
    const pub = c.publicKey as forge.pki.rsa.PublicKey;
    return pub.n && pub.n.equals(key.n) && pub.e.equals(key.e);
  });
  if (!leaf) throw new BadRequestException('The file has no certificate matching its private key');
  if (leaf.validity.notAfter <= now) throw new BadRequestException('The certificate is expired');
  if (leaf.validity.notBefore > now) throw new BadRequestException('The certificate is not valid yet');
  return {
    subject: subjectOf(leaf),
    serial: leaf.serialNumber,
    fingerprint_sha256: fingerprintOf(leaf),
    not_before: leaf.validity.notBefore,
    not_after: leaf.validity.notAfter,
  };
}
