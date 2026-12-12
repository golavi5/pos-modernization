/**
 * SPEC-FISC-004 T-03 (ADR-007 controls 2-4) against a real MySQL 8: signing through the real custody
 * store, the append-only triggers (created by the real migration), and "a dump cannot sign".
 * Throwaway DB on port 3319.
 */
import 'reflect-metadata';
import { createHash, randomBytes, verify, X509Certificate } from 'crypto';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { CertificateCustody } from '../src/modules/fiscal/custody/certificate-custody.service';
import { open } from '../src/modules/fiscal/custody/envelope';
import { SigningService } from '../src/modules/fiscal/custody/signing.service';
import { makeP12 } from '../src/modules/fiscal/custody/test-p12';
import { FiscalModule } from '../src/modules/fiscal/fiscal.module';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const PASS = 'e2e-passphrase-0123';
const AUTH = { authorizationId: 'sale-42', actor: 'system:pos', kind: 'system' as const, documentRef: 'doc-42' };
const DATA = Buffer.from('<Invoice>e2e</Invoice>');

describe('signing (e2e, real MySQL)', () => {
  let ds: DataSource;
  let custody: CertificateCustody;
  let signing: SigningService;
  let close: () => Promise<void>;
  const kek = randomBytes(32).toString('base64');

  beforeAll(async () => {
    process.env.FISCAL_KEK = kek;
    const mod = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        TypeOrmModule.forRoot({
          ...(dataSourceOptions as object),
          host: '127.0.0.1', port: 3319, username: 'root', password: 'locktest', database: 'pos_lock_test',
          synchronize: false, dropSchema: true, migrationsRun: true, // triggers come from the real migration
        } as never),
        FiscalModule,
      ],
    }).compile();
    const app = mod.createNestApplication();
    await app.init();
    close = () => app.close();
    ds = app.get(DataSource);
    custody = app.get(CertificateCustody);
    signing = app.get(SigningService);
    await custody.store(COMPANY, makeP12({ passphrase: PASS }), PASS);
  });

  afterAll(async () => {
    delete process.env.FISCAL_KEK;
    await close?.();
  });

  const rows = () => ds.query('SELECT * FROM fiscal_signing_log WHERE company_id = ?', [COMPANY]);

  it('signs through the real custody store and writes one log row with the payload hash', async () => {
    const r = await signing.sign(COMPANY, DATA, AUTH);
    expect(verify('sha256', DATA, new X509Certificate(r.certificateChain[0]).publicKey, r.signature)).toBe(true);
    const [row, ...rest] = await rows();
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({
      authorization_id: 'sale-42', actor: 'system:pos', kind: 'system', document_ref: 'doc-42',
      payload_sha256: createHash('sha256').update(DATA).digest('hex'), certificate_fingerprint: r.fingerprint,
    });
  });

  it('triggers: INSERT works, UPDATE and DELETE fail with SQLSTATE 45000', async () => {
    await expect(ds.query('UPDATE fiscal_signing_log SET actor = ?', ['evil'])).rejects.toMatchObject({ sqlState: '45000' });
    await expect(ds.query('DELETE FROM fiscal_signing_log')).rejects.toMatchObject({ sqlState: '45000' });
  });

  it('a log row survives revoking the certificate, and signing then refuses', async () => {
    await custody.store(COMPANY, makeP12({ passphrase: PASS }), PASS);
    await signing.sign(COMPANY, DATA, AUTH);
    const before = (await rows()).length;
    await custody.revoke(COMPANY);
    expect(await rows()).toHaveLength(before);
    await expect(signing.sign(COMPANY, DATA, AUTH)).rejects.toThrow('No active certificate');
    expect(await rows()).toHaveLength(before);
  });

  it('a dump of fiscal_certificates + fiscal_signing_log alone cannot produce a signature', async () => {
    await custody.store(COMPANY, makeP12({ passphrase: PASS }), PASS);
    await signing.sign(COMPANY, DATA, AUTH);
    const dump = JSON.stringify({ certs: await ds.query('SELECT * FROM fiscal_certificates'), log: await rows() });
    expect(dump).not.toContain(PASS);
    const [cert] = await ds.query("SELECT * FROM fiscal_certificates WHERE status = 'active'");
    const sealed = { wrappedKey: cert.wrapped_data_key, ciphertext: cert.payload_encrypted };
    expect(() => open(randomBytes(32), COMPANY, sealed)).toThrow();
  });
});
