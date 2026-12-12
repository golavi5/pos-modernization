/**
 * SPEC-FISC-004 T-06 against a real MySQL 8: build, sign, ZIP, send and poll with the real custody
 * store and SigningService; DIAN is a local HTTP server with SYNTHETIC answers. One append-only log
 * row per signature, polls included. Throwaway DB on port 3319.
 */
import 'reflect-metadata';
import { createHash, randomBytes } from 'crypto';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { CertificateCustody } from '../src/modules/fiscal/custody/certificate-custody.service';
import { SigningService } from '../src/modules/fiscal/custody/signing.service';
import { DianClient } from '../src/modules/fiscal/dian/dian.client';
import {
  xmlFileName,
  zipFileName,
} from '../src/modules/fiscal/dian/dian.naming';
import * as t from '../src/modules/fiscal/dian/dian.test-data.spec-util';
import { DianCallContext } from '../src/modules/fiscal/dian/dian.types';
import { buildZip } from '../src/modules/fiscal/dian/dian.zip';
import { FiscalModule } from '../src/modules/fiscal/fiscal.module';
import { buildInvoiceXml } from '../src/modules/fiscal/ubl/invoice.builder';
import * as d from '../src/modules/fiscal/ubl/ubl.test-data.spec-util';
import { XadesSigner } from '../src/modules/fiscal/xades/xades.signer';
import * as x from '../src/modules/fiscal/xades/xades.test-data.spec-util';

const COMPANY = '44444444-4444-4444-8444-444444444444';

describe('DIAN client (e2e, real MySQL, local fake DIAN)', () => {
  let ds: DataSource;
  let signer: XadesSigner;
  let signing: SigningService;
  let registered: DianClient;
  let dian: Awaited<ReturnType<typeof t.fakeDian>>;
  let answers: string[] = [];
  let close: () => Promise<void>;

  beforeAll(async () => {
    process.env.FISCAL_KEK = randomBytes(32).toString('base64');
    const mod = await Test.createTestingModule({
      imports: [
        LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
        TypeOrmModule.forRoot({
          ...(dataSourceOptions as object),
          host: '127.0.0.1',
          port: 3319,
          username: 'root',
          password: 'locktest',
          database: 'pos_lock_test',
          synchronize: false,
          dropSchema: true,
          migrationsRun: true,
        } as never),
        FiscalModule,
      ],
    }).compile();
    const app = mod.createNestApplication();
    await app.init();
    close = () => app.close();
    ds = app.get(DataSource);
    signer = app.get(XadesSigner);
    signing = app.get(SigningService);
    registered = app.get(DianClient);
    dian = await t.fakeDian(() => ({ body: answers.shift()! }));
    await app.get(CertificateCustody).store(COMPANY, x.makeChainP12(), x.PASS);
  });

  afterAll(async () => {
    delete process.env.FISCAL_KEK;
    await dian?.close();
    await close?.();
  });

  it('is provided by the fiscal module', () => {
    expect(registered).toBeInstanceOf(DianClient);
  });

  it('signs, zips, sends and polls: one signing-log row per request', async () => {
    const built = buildInvoiceXml(
      d.invoice([d.LINE_19]),
      d.CTX,
      d.extras(),
      d.NOW,
    );
    const signed = await signer.signUblDocument(built.xml, {
      companyId: COMPANY,
      auth: x.AUTH,
      documentRef: built.documentId,
    });
    const names = { nit: d.CTX.nit, year: 2026, sequence: 1 };
    const zip = {
      fileName: zipFileName(names),
      content: await buildZip(
        [{ fileName: xmlFileName('fv', names), content: signed.signedXml }],
        d.NOW,
      ),
    };
    const client = new DianClient(signing, { fetch: dian.fetch });
    const ctx: DianCallContext = {
      companyId: COMPANY,
      environment: 'habilitacion',
      actor: 'e2e',
      documentRef: built.documentId,
    };

    answers = [
      t.RECEIVED,
      t.zipStatusResponse(t.PENDING),
      t.zipStatusResponse(t.SET_ACCEPTED),
    ];
    const upload = await client.sendTestSet(ctx, 'set-1', zip);
    expect((await client.getStatusZip(ctx, upload.zipKey!))[0].outcome).toBe(
      'pending',
    );
    expect((await client.getStatusZip(ctx, upload.zipKey!))[0].outcome).toBe(
      'accepted',
    );

    const rows: Array<Record<string, string>> = await ds.query(
      'SELECT * FROM fiscal_signing_log WHERE company_id = ? AND actor = ?',
      [COMPANY, 'e2e'],
    );
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.authorization_id)).size).toBe(3);
    expect(
      rows.every(
        (r) => r.kind === 'system' && r.document_ref === built.documentId,
      ),
    ).toBe(true);
    expect(
      await ds.query('SELECT COUNT(*) AS n FROM fiscal_signing_log'),
    ).toEqual([{ n: '4' }]); // + the XAdES one

    // The logged hashes are those of the canonical SignedInfo of the requests actually received (libxml2).
    const sent = await Promise.all(
      dian.received.map((r) => t.libxmlExcC14n(r.body, 'ds:SignedInfo')),
    );
    const hashes = sent.map((b) =>
      createHash('sha256').update(b).digest('hex'),
    );
    expect(rows.map((r) => r.payload_sha256).sort()).toEqual(hashes.sort());
    for (const r of dian.received)
      expect(t.verifiesWithXmlCrypto(r.body, t.tokenCert(r.body))).toBe(true);
  });
});
