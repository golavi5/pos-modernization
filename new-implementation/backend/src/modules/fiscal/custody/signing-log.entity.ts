import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { SigningKind } from './signing.types';

/**
 * ADR-007 control 4: append-only record of every signature. MySQL triggers reject UPDATE and DELETE
 * (see the migration); the code only ever `insert`s. No secrets and no payload, only its hash.
 */
@Entity('fiscal_signing_log')
@Index(['company_id', 'created_at'])
export class FiscalSigningLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'char', length: 36 })
  company_id: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  document_ref: string | null;

  @Column({ type: 'varchar', length: 64 })
  authorization_id: string;

  @Column({ type: 'varchar', length: 128 })
  actor: string;

  @Column({ type: 'varchar', length: 32 })
  kind: SigningKind;

  @Column({ type: 'char', length: 64 })
  payload_sha256: string;

  @Column({ type: 'char', length: 64 })
  certificate_fingerprint: string;

  @CreateDateColumn({ name: 'created_at', precision: 6 })
  created_at: Date;
}
