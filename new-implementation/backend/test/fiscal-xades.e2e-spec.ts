/**
 * SPEC-FISC-004 T-05 against a real MySQL 8: a UBL document signed through the real custody store and
 * SigningService (certificate chain generated in memory), one append-only log row per document.
 * Throwaway DB on port 3319.
 */
import 'reflect-metadata';
import { randomBytes } from 'crypto';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { CertificateCustody } from '../src/modules/fiscal/custody/certificate-custody.service';
import { FiscalModule } from '../src/modules/fiscal/fiscal.module';
import { buildInvoiceXml } from '../src/modules/fiscal/ubl/invoice.builder';
import * as d from '../src/modules/fiscal/ubl/ubl.test-data.spec-util';
import { validateSigned } from '../src/modules/fiscal/ubl/xsd-validator.spec-util';
import { XadesSigner } from '../src/modules/fiscal/xades/xades.signer';
import * as t from '../src/modules/fiscal/xades/xades.test-data.spec-util';

const COMPANY = '33333333-3333-4333-8333-333333333333';

describe('XAdES signature (e2e, real MySQL)', () => {
  let ds: DataSource;
  let custody: CertificateCustody;
  let signer: XadesSigner;
  let close: () => Promise<void>;

  beforeAll(async () => {
    process.env.FISCAL_KEK = randomBytes(32).toString('base64');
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
    }).compile();
    const app = mod.createNestApplication();
    await app.init();
    close = () => app.close();
    ds = app.get(DataSource);
    custody = app.get(CertificateCustody);
    signer = app.get(XadesSigner);
    await custody.store(COMPANY, t.makeChainP12(), t.PASS);
  });

  afterAll(async () => {
    delete process.env.FISCAL_KEK;
    await close?.();
  });

  const rows = () => ds.query('SELECT * FROM fiscal_signing_log WHERE company_id = ?', [COMPANY]);

  it('signs an invoice with the custodied certificate: XSD-valid, verifiable, one log row', async () => {
    const built = buildInvoiceXml(d.invoice([d.LINE_19]), d.CTX, d.extras(), d.NOW);
    const r = await signer.signUblDocument(built.xml, { companyId: COMPANY, auth: t.AUTH, documentRef: 'SETP990058987' });
    expect(await validateSigned(r.signedXml, 'Invoice')).toEqual([]);
    expect(t.checkWithXmlCrypto(r.signedXml, t.certsIn(r.signedXml)[0])).toBe(true);
    const [row, ...rest] = await rows();
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ document_ref: 'SETP990058987', certificate_fingerprint: r.certificateFingerprint });
    const signedInfo = await t.libxmlC14n(t.standaloneFragment(r.signedXml, 'ds:SignedInfo'));
    expect(Buffer.from(row.payload_sha256, 'hex').toString('base64')).toBe(t.sha256(signedInfo));
  });

  it('a revoked certificate signs nothing and adds no log row', async () => {
    await custody.revoke(COMPANY);
    const built = buildInvoiceXml(d.invoice([d.LINE_19]), d.CTX, d.extras(), d.NOW);
    await expect(signer.signUblDocument(built.xml, { companyId: COMPANY, auth: t.AUTH })).rejects.toThrow();
    expect(await rows()).toHaveLength(1);
  });
});
