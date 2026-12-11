import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * `order_id` only linked rows queued by the sale-close flow removed on 2026-12-11 (see
 * 1782700000000); documents emitted through the API always had it NULL. Dropping it loses the
 * order link of any legacy POS row. `down` restores the schema only (nullable, unique); the
 * values are not recoverable.
 */
export class DropFiscalOutboxOrderId1782800000000 implements MigrationInterface {
  name = 'DropFiscalOutboxOrderId1782800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX \`IDX_f369ce912d786b23edd67ca717\` ON \`fiscal_emission_outbox\``);
    await q.query(`ALTER TABLE \`fiscal_emission_outbox\` DROP COLUMN \`order_id\``);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE \`fiscal_emission_outbox\` ADD \`order_id\` char(36) NULL`);
    await q.query(`CREATE UNIQUE INDEX \`IDX_f369ce912d786b23edd67ca717\` ON \`fiscal_emission_outbox\` (\`order_id\`)`);
  }
}
