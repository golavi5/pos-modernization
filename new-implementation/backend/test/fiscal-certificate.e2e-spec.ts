/**
 * SPEC-FISC-004 T-02 (ADR-007) against a real MySQL 8: superadmin-only certificate custody,
 * and a raw dump of the table cannot yield the key. Throwaway DB on port 3319.
 */
import 'reflect-metadata';
import { randomBytes } from 'crypto';
import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard';
import { CertificateCustody } from '../src/modules/fiscal/custody/certificate-custody.service';
import { open } from '../src/modules/fiscal/custody/envelope';
import { makeP12 } from '../src/modules/fiscal/custody/test-p12';
import { FiscalModule } from '../src/modules/fiscal/fiscal.module';

const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';
const PASS = 'e2e-passphrase-0123';
const URL = '/fiscal/v1/admin/certificate';

describe('certificate custody (e2e, real MySQL)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const asUser = (company_id: string, roles: string[]) => ({ company_id, roles, hasAnyRole: (r: string[]) => r.some((x) => roles.includes(x)) });
  let user: ReturnType<typeof asUser> | null = asUser(COMPANY_A, ['superadmin']);
  const kek = randomBytes(32).toString('base64');
  const p12 = makeP12({ passphrase: PASS });
  const body = { p12Base64: p12.toString('base64'), passphrase: PASS };

  beforeAll(async () => {
    process.env.FISCAL_KEK = kek;
    const mod = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        TypeOrmModule.forRoot({
          ...(dataSourceOptions as object),
          host: '127.0.0.1', port: 3319, username: 'root', password: 'locktest', database: 'pos_lock_test',
          synchronize: false, dropSchema: true, migrationsRun: true,
        } as never),
        FiscalModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          if (!user) return false;
          ctx.switchToHttp().getRequest().user = user;
          return true;
        },
      })
      .compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    delete process.env.FISCAL_KEK;
    await app?.close();
  });

  const http = () => request(app.getHttpServer());

  it('gates by role: unauthenticated denied, tenant admin 403, superadmin allowed', async () => {
    user = null;
    await http().get(URL).expect(403); // mocked JwtAuthGuard denial surfaces as 403 (the real guard returns 401)
    user = asUser(COMPANY_A, ['admin']);
    await http().post(URL).send(body).expect(403);
    await http().get(URL).expect(403);
    await http().delete(URL).expect(403);
    user = asUser(COMPANY_A, ['superadmin']);
    await http().get(URL).expect(404);
  });

  it('superadmin stores (201), describes (200) without secrets, and revokes (204)', async () => {
    const created = await http().post(URL).send(body).expect(201);
    expect(created.body).toMatchObject({ status: 'active', subject: 'CN=TEST OWNER, O=Test Org' });
    const got = await http().get(URL).expect(200);
    const text = JSON.stringify(got.body);
    expect(text).not.toContain(PASS);
    expect(text).not.toContain(body.p12Base64.slice(0, 40));
    expect(text).not.toMatch(/payload_encrypted|wrapped_data_key/);
    await http().delete(URL).expect(204);
    await http().get(URL).expect(404);
    const [row] = await ds.query('SELECT * FROM fiscal_certificates WHERE company_id = ?', [COMPANY_A]);
    expect(row).toMatchObject({ status: 'revoked', wrapped_data_key: null, payload_encrypted: null });
  });

  it('400s on a wrong passphrase, a garbage file and an oversize body', async () => {
    await http().post(URL).send({ ...body, passphrase: 'nope-nope' }).expect(400);
    await http().post(URL).send({ p12Base64: Buffer.from('garbage').toString('base64'), passphrase: PASS }).expect(400);
    await http().post(URL).send({ p12Base64: 'A'.repeat(70000), passphrase: PASS }).expect(400);
  });

  it('a raw dump of the table cannot yield the key: other KEK or other company fails to open', async () => {
    await http().post(URL).send(body).expect(201);
    const [row] = await ds.query("SELECT * FROM fiscal_certificates WHERE company_id = ? AND status = 'active'", [COMPANY_A]);
    const dump = JSON.stringify(row);
    expect(dump).not.toContain(PASS);
    expect(Buffer.from(row.payload_encrypted, 'base64').toString('latin1')).not.toContain('PKCS');
    const sealed = { wrappedKey: row.wrapped_data_key, ciphertext: row.payload_encrypted };
    expect(() => open(randomBytes(32), COMPANY_A, sealed)).toThrow();
    expect(() => open(Buffer.from(kek, 'base64'), COMPANY_B, sealed)).toThrow();
    expect(JSON.parse(open(Buffer.from(kek, 'base64'), COMPANY_A, sealed)).passphrase).toBe(PASS);
  });

  it('a row copied to another company_id does not unseal; the service unseals the real one', async () => {
    await ds.query(
      "INSERT INTO fiscal_certificates (id, company_id, wrapped_data_key, payload_encrypted, subject, serial, fingerprint_sha256, not_before, not_after, status) SELECT UUID(), ?, wrapped_data_key, payload_encrypted, subject, serial, fingerprint_sha256, not_before, not_after, 'active' FROM fiscal_certificates WHERE company_id = ? AND status = 'active'",
      [COMPANY_B, COMPANY_A],
    );
    const custody = app.get(CertificateCustody);
    await expect(custody.unseal(COMPANY_B)).rejects.toThrow();
    const u = await custody.unseal(COMPANY_A);
    expect(u.passphrase).toBe(PASS);
    expect(u.p12.equals(p12)).toBe(true);
  });

  it('replacing through the API leaves exactly one active row and wipes the old ciphertext', async () => {
    await http().post(URL).send({ p12Base64: makeP12({ passphrase: PASS, cn: 'SECOND' }).toString('base64'), passphrase: PASS }).expect(201);
    const rows = await ds.query('SELECT status, payload_encrypted, wrapped_data_key FROM fiscal_certificates WHERE company_id = ?', [COMPANY_A]);
    expect(rows.filter((r) => r.status === 'active')).toHaveLength(1);
    rows.filter((r) => r.status === 'revoked').forEach((r) => expect(r).toMatchObject({ payload_encrypted: null, wrapped_data_key: null }));
  });
});
