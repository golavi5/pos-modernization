import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Owner decision 2026-12-11: the POS equivalent document leaves the fiscal module; only
 * invoice and credit_note remain. Existing `document_type = 'pos'` rows are kept (the sales
 * book and audit trail reference them), except those still waiting to be sent: `pending` and
 * `sent` become `failed` so the worker never picks up a type it can no longer emit, and the
 * reconciliation view shows why. Rows already validated/rejected/failed are untouched.
 * `down` restores the schema only: POS numbering values and the previous row status are not recoverable.
 */
export class RemoveFiscalPosDocument1782700000000 implements MigrationInterface {
  name = 'RemoveFiscalPosDocument1782700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE \`fiscal_emission_outbox\` SET \`status\` = 'failed', \`last_error\` = 'POS equivalent document was removed from the fiscal module (2026-12-11); not sent' WHERE \`document_type\` = 'pos' AND \`status\` IN ('pending', 'sent')`);
    await q.query(`ALTER TABLE \`fiscal_emission_outbox\` ALTER \`document_type\` DROP DEFAULT`);
    await q.query(`ALTER TABLE \`fiscal_plemsi_config\` DROP COLUMN \`pos_resolution\``);
    await q.query(`ALTER TABLE \`fiscal_plemsi_config\` DROP COLUMN \`pos_prefix\``);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE \`fiscal_plemsi_config\` ADD \`pos_prefix\` varchar(16) NULL`);
    await q.query(`ALTER TABLE \`fiscal_plemsi_config\` ADD \`pos_resolution\` varchar(32) NULL`);
    await q.query(`ALTER TABLE \`fiscal_emission_outbox\` ALTER \`document_type\` SET DEFAULT 'pos'`);
  }
}
