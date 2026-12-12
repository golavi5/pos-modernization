import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import * as forge from 'node-forge';
import { Repository } from 'typeorm';
import { CertificateCustody } from './certificate-custody.service';
import { FiscalSigningLog } from './signing-log.entity';
import { validateAuthorization } from './signing-authorization';
import { SignatureResult, SigningAuthorization } from './signing.types';

const FAILED = 'Signing failed';
interface KeyMaterial {
  key: forge.pki.rsa.PrivateKey;
  leaf: forge.pki.Certificate;
  fingerprint: string;
  chain: Buffer[];
}
const der = (c: forge.pki.Certificate): Buffer => Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), 'binary');

/**
 * ADR-007 controls 2-4 (SPEC-FISC-004 T-03). The ONLY caller of `CertificateCustody.unseal`. The p12,
 * passphrase and private key live inside one `sign` call: never logged, returned, serialized or cached.
 * `sign` order: validate authorization -> check certificate validity (metadata only) -> write the log row
 * -> unseal -> sign -> self-check, so a row also records an attempt whose signing then failed.
 * `signPrepared` (T-05) unseals before writing the row; see its comment. Both write the row before the key is used.
 * Follow-up (needs separate DB users, not available with one app user): INSERT/SELECT-only grants on the log.
 */
@Injectable()
export class SigningService {
  constructor(
    private readonly custody: CertificateCustody,
    @InjectRepository(FiscalSigningLog) private readonly log: Repository<FiscalSigningLog>,
  ) {}

  async sign(companyId: string, data: Buffer, auth: SigningAuthorization): Promise<SignatureResult> {
    const a = validateAuthorization(auth);
    const meta = await this.describeValid(companyId);
    await this.record(companyId, a, data, meta.fingerprint_sha256);
    const unsealed = await this.custody.unseal(companyId);
    try {
      return this.signWith(this.open(unsealed.p12, unsealed.passphrase, meta.fingerprint_sha256), data);
    } finally {
      unsealed.p12.fill(0);
    }
  }

  /**
   * Same controls as `sign`, for a payload that embeds the signer's PUBLIC chain (XAdES SignedProperties
   * carry the signing-certificate digest, and the chain exists only inside the p12). Unseal -> open ->
   * `prepare(chain)` builds the bytes to sign from public certificates only (DER, leaf first) -> the log row
   * is written -> only then is the key used. One call, one row; a failure before the row leaves no signature.
   * Unlike `sign`, a failure of unseal/open/prepare leaves no row (the payload hash is not known yet).
   */
  async signPrepared(companyId: string, auth: SigningAuthorization, prepare: (chain: Buffer[]) => Buffer): Promise<SignatureResult> {
    const a = validateAuthorization(auth);
    const meta = await this.describeValid(companyId);
    const unsealed = await this.custody.unseal(companyId);
    try {
      const material = this.open(unsealed.p12, unsealed.passphrase, meta.fingerprint_sha256);
      const data = prepare(material.chain);
      await this.record(companyId, a, data, meta.fingerprint_sha256);
      return this.signWith(material, data);
    } finally {
      unsealed.p12.fill(0);
    }
  }

  private async describeValid(companyId: string) {
    const meta = await this.custody.describe(companyId); // 404 when none or revoked; no secrets
    const now = new Date();
    if (meta.not_after <= now || meta.not_before > now) throw new ForbiddenException('The signing certificate is not valid at this time');
    return meta;
  }

  private async record(companyId: string, a: SigningAuthorization, data: Buffer, fingerprint: string): Promise<void> {
    await this.log.insert({
      company_id: companyId,
      document_ref: a.documentRef ?? null,
      authorization_id: a.authorizationId,
      actor: a.actor,
      kind: a.kind,
      payload_sha256: createHash('sha256').update(data).digest('hex'),
      certificate_fingerprint: fingerprint,
    });
  }

  private open(p12: Buffer, passphrase: string, expectedFingerprint: string): KeyMaterial {
    try {
      const pfx = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(p12.toString('binary'))), false, passphrase);
      const keyBags = [
        ...(pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
        ...(pfx.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
      ];
      const key = keyBags.map((b) => b.key as forge.pki.rsa.PrivateKey | undefined).find((k) => k && k.n);
      const certs = (pfx.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
        .map((b) => b.cert)
        .filter((c): c is forge.pki.Certificate => !!c);
      const leaf = key && certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n.equals(key.n));
      if (!key || !leaf) throw new Error('no key');
      const leafDer = der(leaf);
      const fingerprint = createHash('sha256').update(leafDer).digest('hex');
      if (fingerprint !== expectedFingerprint) throw new Error('certificate mismatch');
      return { key, leaf, fingerprint, chain: [leafDer, ...certs.filter((c) => c !== leaf).map(der)] };
    } catch {
      throw new ForbiddenException(FAILED); // fixed message: nothing from the p12 or key may leak
    }
  }

  private signWith(m: KeyMaterial, data: Buffer): SignatureResult {
    try {
      const digest = () => forge.md.sha256.create().update(data.toString('binary'));
      const signature = Buffer.from(m.key.sign(digest()), 'binary');
      if (!(m.leaf.publicKey as forge.pki.rsa.PublicKey).verify(digest().digest().bytes(), signature.toString('binary'))) throw new Error('self-check');
      return { signature, certificateChain: m.chain, fingerprint: m.fingerprint };
    } catch {
      throw new ForbiddenException(FAILED);
    }
  }
}
