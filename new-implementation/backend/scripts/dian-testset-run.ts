/**
 * SPEC-FISC-004 T-06, owner-run: send ONE invoice to the DIAN HABILITACION service through the real
 * stack (custody, SigningService, T-04 builder, XadesSigner, DianClient): SendTestSetAsync + polling,
 * or with `--sync` SendBillSync (one document, immediate answer, no TEST_SET_ID; for a completed set).
 * `--credit-note <signed-invoice.xml>` (implies --sync) sends a nota credito cancelling that accepted
 * invoice (its number, CUFE and date are read from the XML, e.g. the one a previous --out wrote);
 * prefix NC, number = FILE_SEQUENCE, same single line as the test invoice.
 * Run it on the owner's laptop, from new-implementation/backend, against a throwaway MySQL:
 *
 *   docker run -d --name pos-dian-db -e MYSQL_ROOT_PASSWORD=locktest -e MYSQL_DATABASE=pos_lock_test -p 3319:3306 mysql:8.0
 *   npx ts-node --transpile-only scripts/dian-testset-run.ts <env-file> [--check] [--sync] [--credit-note <xml>] [--out <dir>]
 *   docker rm -f pos-dian-db
 *
 * The database on 127.0.0.1:3319 is DROPPED on every run. <env-file> (see dian-testset.env.example)
 * is chmod 600 and outside the repo. `--check` validates it, opens the .p12, builds, signs and
 * XSD-validates locally and SENDS NOTHING (it still needs the database: signing is logged there).
 * `--out` (outside the repo) receives the signed XML and the parsed DIAN answer, nothing else.
 * Habilitacion only: this script has no production path.
 */
process.env.NODE_ENV = 'test'; // no outbox timer
import 'reflect-metadata';
import { randomBytes, randomUUID } from 'crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'fs';
import * as forge from 'node-forge';
import { dirname, isAbsolute, join, relative, resolve } from 'path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../src/database/data-source';
import { CertificateCustody } from '../src/modules/fiscal/custody/certificate-custody.service';
import { DianClient } from '../src/modules/fiscal/dian/dian.client';
import { DIAN_ENDPOINTS } from '../src/modules/fiscal/dian/dian.constants';
import { xmlFileName, zipFileName } from '../src/modules/fiscal/dian/dian.naming';
import { DianCallContext, DianStatus } from '../src/modules/fiscal/dian/dian.types';
import { buildZip } from '../src/modules/fiscal/dian/dian.zip';
import { FiscalModule } from '../src/modules/fiscal/fiscal.module';
import { splitNit } from '../src/modules/fiscal/fiscal-profile/nit';
import { buildCreditNoteXml } from '../src/modules/fiscal/ubl/credit-note.builder';
import { buildInvoiceXml } from '../src/modules/fiscal/ubl/invoice.builder';
import { DianIssuerContext } from '../src/modules/fiscal/ubl/ubl.types';
import { validateSigned } from '../src/modules/fiscal/ubl/xsd-validator.spec-util';
import { parseXml } from '../src/modules/fiscal/xades/xades.c14n';
import { XadesSigner } from '../src/modules/fiscal/xades/xades.signer';

const REQUIRED = [
  'DIAN_ENVIRONMENT', 'P12_PATH', 'P12_PASSPHRASE', 'SOFTWARE_ID', 'SOFTWARE_PIN', 'TECHNICAL_KEY', 'TEST_SET_ID',
  'ISSUER_NIT', 'ISSUER_LEGAL_NAME', 'ISSUER_ORGANIZATION_TYPE', 'ISSUER_RESPONSIBILITIES', 'ISSUER_TAX_SCHEME',
  'ISSUER_MUNICIPALITY_CODE', 'ISSUER_CITY', 'ISSUER_DEPARTMENT_CODE', 'ISSUER_DEPARTMENT', 'ISSUER_ADDRESS',
  'RESOLUTION', 'RESOLUTION_START_DATE', 'RESOLUTION_END_DATE', 'PREFIX', 'RANGE_FROM', 'RANGE_TO',
  'INVOICE_NUMBER', 'FILE_SEQUENCE',
] as const;
type Env = Record<(typeof REQUIRED)[number], string> & { ISSUER_TRADE_NAME?: string; ISSUER_POSTAL_ZONE?: string };

const POLL_ATTEMPTS = 12;
const POLL_WAIT_MS = 5000;
const ACTOR = 'owner:dian-testset-run';

const secrets: string[] = [];
const redact = (s: unknown) => secrets.reduce((acc, x) => acc.split(x).join('<redacted>'), String(s ?? ''));
const log = (m: string) => console.log(redact(m));
const mask = (s: string | null) => (s ? `${s.slice(0, 8)}…(${s.length})` : 'none');

/** The repository root; a worktree under .claude/worktrees counts as part of the main repository. */
const REPO = realpathSync(resolve(__dirname, '../../..')).split('/.claude/worktrees/')[0];

/** Resolves symlinks of the existing part of `path` and refuses anything inside the repository. */
function outsideRepo(path: string, what: string): string {
  let existing = resolve(path);
  while (!existsSync(existing)) existing = dirname(existing);
  const real = join(realpathSync(existing), relative(existing, resolve(path)));
  const rel = relative(REPO, real);
  if (!rel.startsWith('..') && !isAbsolute(rel)) throw new Error(`${what} must be outside the repository`);
  return real;
}

function loadEnv(path: string, required: readonly (typeof REQUIRED)[number][]): Env {
  const file = outsideRepo(path, 'the env file');
  if ((statSync(file).mode & 0o077) !== 0) throw new Error('the env file must be chmod 600 (it holds secrets)');
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const missing = required.filter((k) => !out[k]);
  if (missing.length) throw new Error(`missing in env file: ${missing.join(', ')}`);
  return out as Env;
}

function issuer(env: Env): DianIssuerContext {
  const nit = splitNit(env.ISSUER_NIT);
  if (!nit) throw new Error('ISSUER_NIT must look like 900123456-8 (with the right DV)');
  const organizationType = Number(env.ISSUER_ORGANIZATION_TYPE);
  if (organizationType !== 1 && organizationType !== 2) throw new Error('ISSUER_ORGANIZATION_TYPE must be 1 or 2');
  const scheme = env.ISSUER_TAX_SCHEME;
  if (scheme !== '01' && scheme !== '04') throw new Error('ISSUER_TAX_SCHEME must be 01 (IVA) or 04 (INC)');
  secrets.push(...[env.P12_PASSPHRASE, env.SOFTWARE_PIN, env.TECHNICAL_KEY, env.TEST_SET_ID, env.SOFTWARE_ID, env.ISSUER_NIT, nit.base, env.ISSUER_LEGAL_NAME, env.ISSUER_TRADE_NAME, env.ISSUER_ADDRESS].filter((s): s is string => !!s && s.length >= 4));
  return {
    environment: 2, // pruebas; there is no other value in this script
    nit: nit.base,
    dv: nit.dv,
    legalName: env.ISSUER_LEGAL_NAME,
    tradeName: env.ISSUER_TRADE_NAME || env.ISSUER_LEGAL_NAME,
    organizationType,
    responsibilities: env.ISSUER_RESPONSIBILITIES.split(';').map((s) => s.trim()).filter(Boolean),
    taxScheme: { id: scheme, name: scheme === '01' ? 'IVA' : 'INC' },
    address: {
      municipalityCode: env.ISSUER_MUNICIPALITY_CODE, cityName: env.ISSUER_CITY, departmentCode: env.ISSUER_DEPARTMENT_CODE,
      departmentName: env.ISSUER_DEPARTMENT, line: env.ISSUER_ADDRESS, ...(env.ISSUER_POSTAL_ZONE ? { postalZone: env.ISSUER_POSTAL_ZONE } : {}),
    },
    software: { providerNit: nit.base, providerDv: nit.dv, id: env.SOFTWARE_ID, pin: env.SOFTWARE_PIN }, // software propio
    technicalKey: env.TECHNICAL_KEY,
    numbering: { resolution: env.RESOLUTION, startDate: env.RESOLUTION_START_DATE, endDate: env.RESOLUTION_END_DATE, prefix: env.PREFIX, from: Number(env.RANGE_FROM), to: Number(env.RANGE_TO) },
  };
}

/** Number of certificates in the .p12. Errors are fixed text: nothing from the file is echoed. */
function countCertificates(p12: Buffer, passphrase: string): number {
  try {
    const pfx = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(p12.toString('binary'))), false, passphrase);
    return pfx.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]?.length ?? 0;
  } catch {
    throw new Error('cannot open the .p12: wrong passphrase or not a PKCS#12 file');
  }
}

/** Number, CUFE and issue date of the invoice being cancelled: direct children of its root. */
function readReference(path: string) {
  const root = parseXml(readFileSync(path, 'utf8')).documentElement;
  if (!root || root.localName !== 'Invoice') throw new Error('--credit-note needs a signed Invoice XML');
  const read = (name: string) => {
    for (let n = root.firstChild; n; n = n.nextSibling) if (n.nodeName === `cbc:${name}`) return n.textContent!.trim();
    throw new Error(`the invoice XML has no cbc:${name}`);
  };
  return { number: read('ID'), cufe: read('UUID'), issueDate: read('IssueDate') };
}

const show = (s: DianStatus) =>
  `outcome=${s.outcome} StatusCode=${s.statusCode ?? '-'} IsValid=${s.isValid ?? '-'} description="${s.statusDescription ?? ''}" message="${s.statusMessage ?? ''}"` +
  s.errorMessages.map((m) => `\n    ${m}`).join('');

@Module({
  imports: [
    LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }),
    TypeOrmModule.forRoot({
      ...(dataSourceOptions as object), host: '127.0.0.1', port: 3319, username: 'root', password: 'locktest', database: 'pos_lock_test',
      synchronize: false, dropSchema: true, migrationsRun: true,
    } as never),
    FiscalModule,
  ],
})
class Root {}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const noteAt = args.indexOf('--credit-note');
  const invoiceXml = noteAt < 0 ? undefined : args[noteAt + 1];
  const sync = args.includes('--sync') || noteAt >= 0;
  const outAt = args.indexOf('--out');
  const out = outAt < 0 ? undefined : args[outAt + 1];
  const valueAt = [outAt, noteAt].filter((i) => i >= 0).map((i) => i + 1);
  const [file] = args.filter((a, i) => !a.startsWith('--') && !valueAt.includes(i));
  if (!file || (outAt >= 0 && !out) || (noteAt >= 0 && !invoiceXml)) throw new Error('usage: dian-testset-run.ts <env-file> [--check] [--sync] [--credit-note <xml>] [--out <dir>]');
  const outDir = out ? outsideRepo(out, '--out') : undefined;

  const env = loadEnv(file, sync ? REQUIRED.filter((k) => k !== 'TEST_SET_ID') : REQUIRED);
  if (env.DIAN_ENVIRONMENT !== 'habilitacion') throw new Error('this script only runs in habilitacion: set DIAN_ENVIRONMENT=habilitacion');
  const ctx = issuer(env);
  const p12 = readFileSync(outsideRepo(env.P12_PATH, 'the .p12'));
  const certificates = countCertificates(p12, env.P12_PASSPHRASE);
  log(`env file ok; .p12 opened: ${certificates} certificate(s)`);
  if (certificates < 3) log('WARNING: anexo DC25 expects a chain of at least three certificates; DIAN may reject this signature');

  process.env.FISCAL_KEK = randomBytes(32).toString('base64'); // throwaway, dies with the process
  const app = await NestFactory.createApplicationContext(Root, { logger: false, abortOnError: false });
  try {
    const company = randomUUID();
    const stored = await app.get(CertificateCustody).store(company, p12, env.P12_PASSPHRASE);
    log(`certificate stored (throwaway DB): fingerprint ${mask(stored.fingerprint_sha256)}, valid until ${stored.not_after.toISOString().slice(0, 10)}`);

    const now = new Date();
    const line = { code: 'TEST-1', description: 'Producto de prueba', quantity: 1, unitPrice: 10000, ivaRate: 19, subtotal: 10000, ivaAmount: 1900, total: 11900 };
    const extras = { buyer: null, payment: { form: 1 as const, meansCode: '10' } };
    const built = invoiceXml
      ? buildCreditNoteXml(
          {
            type: 'credit_note', prefix: 'NC', number: Number(env.FILE_SEQUENCE), resolution: env.RESOLUTION, lines: [line], buyer: null, sendEmail: false,
            reference: readReference(invoiceXml), discrepancyCode: 2, // anexo 13.2.4: anulacion de factura electronica
            discrepancyDescription: 'Anulación de factura electrónica', // CBF04: DIAN's list wording for concept 2
          },
          ctx, extras, now,
        )
      : buildInvoiceXml(
          { type: 'invoice', prefix: env.PREFIX, number: Number(env.INVOICE_NUMBER), resolution: env.RESOLUTION, lines: [line], buyer: null, sendEmail: false },
          ctx, extras, now,
        );
    const signed = await app.get(XadesSigner).signUblDocument(built.xml, {
      companyId: company, documentRef: built.documentId, auth: { authorizationId: `testset:${randomUUID()}`, actor: ACTOR, kind: 'system' },
    });
    const invalid = await validateSigned(signed.signedXml, invoiceXml ? 'CreditNote' : 'Invoice');
    if (invalid.length) throw new Error(`the signed invoice does not validate against the DIAN XSD:\n${invalid.join('\n')}`);
    const names = { nit: ctx.nit, year: Number(built.issueDate.slice(0, 4)), sequence: Number(env.FILE_SEQUENCE) };
    const xmlName = xmlFileName(invoiceXml ? 'nc' : 'fv', names);
    const zip = { fileName: zipFileName(names), content: await buildZip([{ fileName: xmlName, content: signed.signedXml }], now) };
    log(`built, signed and XSD-valid: ${built.documentId}, ${built.uuidAlgorithm.slice(0, 4)} ${mask(built.uuid)}, ${xmlName} in ${zip.fileName} (${zip.content.length} bytes)`);

    const save = (name: string, data: string) => {
      if (!outDir) return;
      mkdirSync(outDir, { recursive: true, mode: 0o700 });
      writeFileSync(join(outDir, name), data, { mode: 0o600 });
      log(`written to --out: ${name}`);
    };
    save(xmlName, signed.signedXml);
    const logRows = async () => `signing-log rows: ${(await app.get(DataSource).query('SELECT COUNT(*) AS n FROM fiscal_signing_log'))[0].n}`;
    const url = DIAN_ENDPOINTS.habilitacion;
    if (check) {
      log(`${await logRows()}\n--check: nothing was sent. A real run would POST to ${url} (compare it with the URL the DIAN portal shows).`);
      return 0;
    }

    const dian = app.get(DianClient);
    const call: DianCallContext = { companyId: company, environment: 'habilitacion', actor: ACTOR, documentRef: built.documentId };
    if (sync) {
      log(`SendBillSync -> ${url}`);
      const status = await dian.sendBillSync(call, zip);
      log(`  ${show(status)}`);
      save('dian-response.json', JSON.stringify({ status }, null, 2));
      log(`${await logRows()}\nSUMMARY: ${built.documentId} is ${status.outcome === 'accepted' ? 'reported ACCEPTED' : 'NOT confirmed as accepted'}.`);
      return status.outcome === 'accepted' ? 0 : 2;
    }
    log(`SendTestSetAsync -> ${url}`);
    const upload = await dian.sendTestSet(call, env.TEST_SET_ID, zip);
    log(`upload: outcome=${upload.outcome} ZipKey=${mask(upload.zipKey)}${upload.messages.map((m) => `\n    ${m.message}`).join('')}`);
    let statuses: DianStatus[] = [];
    const answer = () => save('dian-response.json', JSON.stringify({ upload, statuses }, null, 2));
    if (upload.outcome !== 'received' || !upload.zipKey) {
      answer();
      return 2;
    }
    try {
      for (let attempt = 1; attempt <= POLL_ATTEMPTS; attempt++) {
        await new Promise((r) => setTimeout(r, POLL_WAIT_MS));
        statuses = await dian.getStatusZip(call, upload.zipKey);
        log(`GetStatusZip ${attempt}/${POLL_ATTEMPTS}:\n  ${statuses.map(show).join('\n  ')}`);
        if (statuses.every((s) => s.outcome !== 'pending' && s.outcome !== 'unknown')) break;
      }
    } finally {
      answer(); // keeps the full ZipKey even when a poll fails
    }
    const accepted = statuses.every((s) => s.outcome === 'accepted');
    log(`${await logRows()}\nSUMMARY: the ZIP / test set is ${accepted ? 'reported ACCEPTED' : 'NOT confirmed as accepted'}.`);
    log(`This does not prove ${built.documentId} itself was accepted: read its result in the DIAN portal.`);
    return accepted ? 0 : 2;
  } finally {
    await app.close();
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`FAILED: ${redact((e as Error).message)}`);
    process.exit(1);
  },
);
