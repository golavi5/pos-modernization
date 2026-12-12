import * as forge from 'node-forge';

/** Test helper: builds a self-signed RSA PKCS#12 in memory. Never use outside specs; no real certificate is ever committed. */
export function makeP12(opts: { passphrase: string; expired?: boolean; withKey?: boolean; cn?: string }): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '0a1b2c';
  const day = 86400000;
  cert.validity.notBefore = new Date(Date.now() - (opts.expired ? 60 : 1) * day);
  cert.validity.notAfter = new Date(Date.now() + (opts.expired ? -30 : 365) * day);
  const attrs = [{ name: 'commonName', value: opts.cn ?? 'TEST OWNER' }, { name: 'organizationName', value: 'Test Org' }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(opts.withKey === false ? null : keys.privateKey, [cert], opts.passphrase, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}
