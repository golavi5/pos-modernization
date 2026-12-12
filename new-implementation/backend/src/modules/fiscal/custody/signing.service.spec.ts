import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes, verify, X509Certificate } from 'crypto';
import { CertificateCustody } from './certificate-custody.service';
import { FiscalCertificate } from './fiscal-certificate.entity';
import { SigningService } from './signing.service';
import { SigningAuthorization } from './signing.types';
import { makeP12 } from './test-p12';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const PASS = 'test-passphrase-123';
const AUTH: SigningAuthorization = { authorizationId: 'auth-1', actor: 'system:pos', kind: 'system', documentRef: 'doc-1' };
const DATA = Buffer.from('<Invoice>signed bytes</Invoice>');

function fakeCertRepo() {
  const rows: FiscalCertificate[] = [];
  const match = (r: FiscalCertificate, w: Partial<FiscalCertificate>) => Object.entries(w).every(([k, v]) => r[k] === v);
  const repo = {
    rows,
    findOne: async ({ where }) => [...rows].reverse().find((r) => match(r, where)) ?? null,
    update: async (w, patch) => { rows.filter((r) => (typeof w === 'string' ? r.id === w : match(r, w))).forEach((r) => Object.assign(r, patch)); },
    create: (x) => ({ id: `id-${rows.length + 1}`, created_at: new Date(), updated_at: new Date(), ...x }) as FiscalCertificate,
    save: async (x: FiscalCertificate) => { rows.push(x); return x; },
    manager: null as unknown,
  };
  repo.manager = { transaction: async (fn) => fn({ getRepository: () => repo }) };
  return repo;
}

describe('SigningService', () => {
  let certs: ReturnType<typeof fakeCertRepo>;
  let custody: CertificateCustody;
  let unseal: jest.SpyInstance;
  let logRows: Record<string, unknown>[];
  let failInsert: boolean;
  let svc: SigningService;
  const p12 = makeP12({ passphrase: PASS });

  beforeEach(async () => {
    process.env.FISCAL_KEK = randomBytes(32).toString('base64');
    certs = fakeCertRepo();
    custody = new CertificateCustody(certs as never);
    unseal = jest.spyOn(custody, 'unseal');
    logRows = [];
    failInsert = false;
    const log = { insert: async (row) => { if (failInsert) throw new Error('db down'); logRows.push(row); } };
    svc = new SigningService(custody, log as never);
    await custody.store(COMPANY, p12, PASS);
  });
  afterEach(() => delete process.env.FISCAL_KEK);

  const refused = async (p: Promise<unknown>, type: new (...a: never[]) => Error) => {
    await expect(p).rejects.toBeInstanceOf(type);
    expect(unseal).not.toHaveBeenCalled();
    expect(logRows).toHaveLength(0);
  };

  it('signs RSA-SHA256 verifiable with the leaf public key, and logs exactly one row', async () => {
    const r = await svc.sign(COMPANY, DATA, AUTH);
    const leaf = new X509Certificate(r.certificateChain[0]);
    expect(verify('sha256', DATA, leaf.publicKey, r.signature)).toBe(true);
    expect(verify('sha256', Buffer.from('other'), leaf.publicKey, r.signature)).toBe(false);
    expect(r.fingerprint).toBe(createHash('sha256').update(r.certificateChain[0]).digest('hex'));
    expect(logRows).toEqual([{
      company_id: COMPANY, document_ref: 'doc-1', authorization_id: 'auth-1', actor: 'system:pos', kind: 'system',
      payload_sha256: createHash('sha256').update(DATA).digest('hex'), certificate_fingerprint: r.fingerprint,
    }]);
  });

  it('signPrepared: hands the public chain to prepare, signs what it returns and logs that hash once', async () => {
    const r = await svc.signPrepared(COMPANY, AUTH, (chain) => Buffer.concat([DATA, chain[0]]));
    const data = Buffer.concat([DATA, r.certificateChain[0]]);
    expect(verify('sha256', data, new X509Certificate(r.certificateChain[0]).publicKey, r.signature)).toBe(true);
    expect(logRows.map((x) => x.payload_sha256)).toEqual([createHash('sha256').update(data).digest('hex')]);
  });

  it('signPrepared: no row and no signature when prepare or the log insert fails; no unseal without authorization', async () => {
    await expect(svc.signPrepared(COMPANY, AUTH, () => { throw new Error('boom'); })).rejects.toThrow('boom');
    failInsert = true;
    await expect(svc.signPrepared(COMPANY, AUTH, () => DATA)).rejects.toThrow('db down');
    expect(logRows).toHaveLength(0);
    unseal.mockClear();
    await refused(svc.signPrepared(COMPANY, { ...AUTH, actor: '' }, () => DATA), BadRequestException);
  });

  it('returns public material only: no private key, passphrase or p12 in any returned value', async () => {
    const r = await svc.sign(COMPANY, DATA, AUTH);
    const all = Buffer.concat([r.signature, ...r.certificateChain, Buffer.from(JSON.stringify(r))]);
    expect(all.includes(Buffer.from(PASS))).toBe(false);
    expect(all.includes(p12)).toBe(false);
    expect(all.toString('latin1')).not.toMatch(/PRIVATE KEY/);
  });

  it.each([
    ['no auth', undefined],
    ['null auth', null],
    ['empty authorizationId', { ...AUTH, authorizationId: '  ' }],
    ['overlong authorizationId', { ...AUTH, authorizationId: 'x'.repeat(65) }],
    ['empty actor', { ...AUTH, actor: '' }],
    ['bad kind', { ...AUTH, kind: 'admin' }],
    ['empty documentRef', { ...AUTH, documentRef: '' }],
  ])('refuses %s before unsealing or logging', async (_n, auth) => {
    await refused(svc.sign(COMPANY, DATA, auth as never), BadRequestException);
  });

  it('refuses when there is no certificate', async () => {
    await refused(svc.sign('22222222-2222-4222-8222-222222222222', DATA, AUTH), NotFoundException);
  });

  it('refuses a revoked certificate', async () => {
    await custody.revoke(COMPANY);
    await refused(svc.sign(COMPANY, DATA, AUTH), NotFoundException);
  });

  it('refuses a certificate that expired after it was stored', async () => {
    certs.rows[0].not_after = new Date(Date.now() - 1000);
    await refused(svc.sign(COMPANY, DATA, AUTH), ForbiddenException);
  });

  it('returns no signature when the log insert fails', async () => {
    failInsert = true;
    await expect(svc.sign(COMPANY, DATA, AUTH)).rejects.toThrow('db down');
    expect(unseal).not.toHaveBeenCalled();
  });

  it('a corrupted sealed payload fails with a fixed message and no secret', async () => {
    jest.spyOn(custody, 'unseal').mockResolvedValue({ p12: Buffer.from('garbage'), passphrase: PASS });
    const err = await svc.sign(COMPANY, DATA, AUTH).catch((e) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect(JSON.stringify(err.getResponse())).not.toContain(PASS);
  });
});
