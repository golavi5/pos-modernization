import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { CertificateStatus } from './certificate.types';

/**
 * Issuer signing certificate (ADR-007). One ACTIVE row per company; a replaced or revoked row keeps
 * its metadata as history while `wrapped_data_key` and `payload_encrypted` are nulled (the key is gone).
 */
@Entity('fiscal_certificates')
@Index(['company_id', 'status'])
export class FiscalCertificate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'char', length: 36 })
  company_id: string;

  @Column({ type: 'text', nullable: true })
  wrapped_data_key: string | null;

  /** Envelope-sealed JSON `{ p12, passphrase }`. */
  @Column({ type: 'mediumtext', nullable: true })
  payload_encrypted: string | null;

  @Column({ type: 'varchar', length: 512 })
  subject: string;

  @Column({ type: 'varchar', length: 128 })
  serial: string;

  @Column({ type: 'char', length: 64 })
  fingerprint_sha256: string;

  @Column({ type: 'datetime' })
  not_before: Date;

  @Column({ type: 'datetime' })
  not_after: Date;

  @Column({ type: 'varchar', length: 16, default: 'active' })
  status: CertificateStatus;

  @CreateDateColumn({ name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at: Date;
}
