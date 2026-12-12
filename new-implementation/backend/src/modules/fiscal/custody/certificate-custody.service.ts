import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CertificateDescription, CertificatePayload, UnsealedCertificate } from './certificate.types';
import { loadKek, open, seal } from './envelope';
import { FiscalCertificate } from './fiscal-certificate.entity';
import { parseP12 } from './p12-parser';

const WIPED = { wrapped_data_key: null, payload_encrypted: null, status: 'revoked' as const };

/**
 * ADR-007 custody of the issuer's signing certificate (SPEC-FISC-004 T-02). Secrets are sealed with
 * the company id as AAD and are never logged, returned or put in an exception. `unseal` is for the
 * future SigningService only (T-03); no controller calls it.
 */
@Injectable()
export class CertificateCustody {
  constructor(@InjectRepository(FiscalCertificate) private readonly repo: Repository<FiscalCertificate>) {}

  /** Validates, seals and stores the certificate; any previous active one is revoked and its ciphertext and wrapped key deleted. */
  async store(companyId: string, p12: Buffer, passphrase: string): Promise<CertificateDescription> {
    const meta = parseP12(p12, passphrase);
    const payload: CertificatePayload = { p12: p12.toString('base64'), passphrase };
    const { wrappedKey, ciphertext } = seal(loadKek(), companyId, JSON.stringify(payload));
    const saved = await this.repo.manager.transaction(async (m) => {
      await m.getRepository(FiscalCertificate).update({ company_id: companyId, status: 'active' }, WIPED);
      return m.getRepository(FiscalCertificate).save(
        m.getRepository(FiscalCertificate).create({ company_id: companyId, wrapped_data_key: wrappedKey, payload_encrypted: ciphertext, status: 'active', ...meta }),
      );
    });
    return this.toDescription(saved);
  }

  /** Metadata only. */
  async describe(companyId: string): Promise<CertificateDescription> {
    return this.toDescription(await this.findActive(companyId));
  }

  async revoke(companyId: string): Promise<void> {
    const row = await this.findActive(companyId);
    await this.repo.update(row.id, WIPED);
  }

  /** INTERNAL (T-03 SigningService only). Callers must not log, return or cache the result beyond one operation. */
  async unseal(companyId: string): Promise<UnsealedCertificate> {
    const row = await this.findActive(companyId);
    const payload = JSON.parse(open(loadKek(), companyId, { wrappedKey: row.wrapped_data_key, ciphertext: row.payload_encrypted })) as CertificatePayload;
    return { p12: Buffer.from(payload.p12, 'base64'), passphrase: payload.passphrase };
  }

  private async findActive(companyId: string): Promise<FiscalCertificate> {
    const row = await this.repo.findOne({ where: { company_id: companyId, status: 'active' }, order: { created_at: 'DESC' } });
    if (!row) throw new NotFoundException('No active certificate for this issuer');
    return row;
  }

  private toDescription(r: FiscalCertificate): CertificateDescription {
    const { subject, serial, fingerprint_sha256, not_before, not_after, status, created_at, updated_at } = r;
    return { subject, serial, fingerprint_sha256, not_before, not_after, status, created_at, updated_at };
  }
}
