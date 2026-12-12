import { MigrationInterface, QueryRunner } from 'typeorm';

/** SPEC-FISC-004 T-02 (ADR-007): signing certificate custody. Ciphertext and wrapped key are nulled on revoke; metadata stays as history. */
export class CreateFiscalCertificates1782900000000 implements MigrationInterface {
  name = 'CreateFiscalCertificates1782900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE \`fiscal_certificates\` (\`id\` varchar(36) NOT NULL, \`company_id\` char(36) NOT NULL, \`wrapped_data_key\` text NULL, \`payload_encrypted\` mediumtext NULL, \`subject\` varchar(512) NOT NULL, \`serial\` varchar(128) NOT NULL, \`fingerprint_sha256\` char(64) NOT NULL, \`not_before\` datetime NOT NULL, \`not_after\` datetime NOT NULL, \`status\` varchar(16) NOT NULL DEFAULT 'active', \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_fiscal_certificates_company_status\` (\`company_id\`, \`status\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE \`fiscal_certificates\``);
  }
}
