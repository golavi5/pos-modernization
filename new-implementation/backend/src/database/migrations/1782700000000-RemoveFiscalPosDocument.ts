import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Owner decision 2026-12-11: the POS equivalent document leaves the fiscal module; only
 * invoice and credit_note remain. Existing `document_type = 'pos'` rows are kept (the sales
 * book and audit trail reference them), except those still in flight. `pending` (never sent) becomes
 * `failed` so the worker never picks up a type it can no longer emit. `sent` (the provider
 * accepted it; the DIAN verdict may still arrive) also becomes `failed` so the worker stops
 * polling, but with a message saying it may be valid. OPERATORS: drain `sent` POS rows
 * (status lookup until validated/rejected) BEFORE deploying; after deploy, check any row with
 * that message directly with the provider. Tenants left without invoice numbering are
 * disabled for emission. Rows already validated/rejected/failed are untouched.
 * `down` restores the schema only: POS numbering values and the previous row status are not recoverable.
 */
export class RemoveFiscalPosDocument1782700000000 implements MigrationInterface {
  name = 'RemoveFiscalPosDocument1782700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE \`fiscal_emission_outbox\` SET \`status\` = 'failed', \`last_error\` = 'POS equivalent document was removed from the fiscal module (2026-12-11); not sent' WHERE \`document_type\` = 'pos' AND \`status\` = 'pending'`);
    await q.query(`UPDATE \`fiscal_emission_outbox\` SET \`status\` = 'failed', \`last_error\` = 'POS equivalent document was removed from the fiscal module (2026-12-11) while the provider had accepted it; the DIAN verdict is unknown, verify with the provider before treating it as unsent' WHERE \`document_type\` = 'pos' AND \`status\` = 'sent'`);
    await q.query(`UPDATE \`fiscal_plemsi_config\` SET \`emission_enabled\` = 0 WHERE \`emission_enabled\` = 1 AND (\`invoice_prefix\` IS NULL OR \`invoice_resolution\` IS NULL)`);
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
