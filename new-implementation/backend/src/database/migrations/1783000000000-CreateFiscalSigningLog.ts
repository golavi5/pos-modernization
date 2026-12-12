import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * SPEC-FISC-004 T-03 (ADR-007 control 4): append-only signing log. The triggers reject UPDATE and DELETE
 * for every DB user, the app's included. Follow-up: a separate INSERT/SELECT-only DB user (one app user today).
 */
export class CreateFiscalSigningLog1783000000000 implements MigrationInterface {
  name = 'CreateFiscalSigningLog1783000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE \`fiscal_signing_log\` (\`id\` varchar(36) NOT NULL, \`company_id\` char(36) NOT NULL, \`document_ref\` varchar(128) NULL, \`authorization_id\` varchar(64) NOT NULL, \`actor\` varchar(128) NOT NULL, \`kind\` varchar(32) NOT NULL, \`payload_sha256\` char(64) NOT NULL, \`certificate_fingerprint\` char(64) NOT NULL, \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX \`IDX_fiscal_signing_log_company_created\` (\`company_id\`, \`created_at\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
    await q.query(`CREATE TRIGGER \`fiscal_signing_log_no_update\` BEFORE UPDATE ON \`fiscal_signing_log\` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fiscal_signing_log is append-only'`);
    await q.query(`CREATE TRIGGER \`fiscal_signing_log_no_delete\` BEFORE DELETE ON \`fiscal_signing_log\` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'fiscal_signing_log is append-only'`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TRIGGER \`fiscal_signing_log_no_update\``);
    await q.query(`DROP TRIGGER \`fiscal_signing_log_no_delete\``);
    await q.query(`DROP TABLE \`fiscal_signing_log\``);
  }
}
