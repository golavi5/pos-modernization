import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { FiscalCertificate } from './fiscal-certificate.entity';
import { CertificateCustody } from './certificate-custody.service';
import { makeP12 } from './test-p12';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const PASS = 'test-passphrase-123';

/** In-memory stand-in for the repository, just enough for the service's queries. */
function fakeRepo() {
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

describe('CertificateCustody', () => {
  let repo: ReturnType<typeof fakeRepo>;
  let svc: CertificateCustody;
  const valid = makeP12({ passphrase: PASS });

  beforeEach(() => {
    process.env.FISCAL_KEK = randomBytes(32).toString('base64');
    repo = fakeRepo();
    svc = new CertificateCustody(repo as never);
  });
  afterEach(() => delete process.env.FISCAL_KEK);

  it('stores a valid p12 and extracts the leaf metadata', async () => {
    const d = await svc.store(COMPANY, valid, PASS);
    expect(d).toMatchObject({ subject: 'CN=TEST OWNER, O=Test Org', status: 'active' });
    expect(d.serial).toBe('0a1b2c');
    expect(d.fingerprint_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(d.not_after.getTime()).toBeGreaterThan(Date.now());
    expect(JSON.stringify(repo.rows)).not.toContain(PASS);
  });

  it('rejects a wrong passphrase without echoing it', async () => {
    const err = await svc.store(COMPANY, valid, 'wrong-passphrase').catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toBe('Wrong certificate passphrase');
    expect(JSON.stringify(err.getResponse())).not.toContain('wrong-passphrase');
    expect(repo.rows).toHaveLength(0);
  });

  it('rejects an unreadable file', async () => {
    await expect(svc.store(COMPANY, Buffer.from('not a p12'), PASS)).rejects.toThrow('not a readable PKCS#12');
  });

  it('rejects an expired certificate', async () => {
    await expect(svc.store(COMPANY, makeP12({ passphrase: PASS, expired: true }), PASS)).rejects.toThrow('expired');
  });

  it('rejects a p12 without a private key', async () => {
    await expect(svc.store(COMPANY, makeP12({ passphrase: PASS, withKey: false }), PASS)).rejects.toThrow('no RSA private key');
  });

  it('replacing revokes the old one and wipes its ciphertext and wrapped key', async () => {
    await svc.store(COMPANY, valid, PASS);
    await svc.store(COMPANY, makeP12({ passphrase: PASS, cn: 'SECOND' }), PASS);
    const [old, current] = repo.rows;
    expect(old).toMatchObject({ status: 'revoked', wrapped_data_key: null, payload_encrypted: null, subject: expect.stringContaining('TEST OWNER') });
    expect(current).toMatchObject({ status: 'active' });
    expect(current.payload_encrypted).toBeTruthy();
    expect((await svc.describe(COMPANY)).subject).toContain('SECOND');
  });

  it('revoke wipes the ciphertext; describe and unseal then 404', async () => {
    await svc.store(COMPANY, valid, PASS);
    await svc.revoke(COMPANY);
    expect(repo.rows[0]).toMatchObject({ status: 'revoked', wrapped_data_key: null, payload_encrypted: null });
    await expect(svc.describe(COMPANY)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.unseal(COMPANY)).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.revoke(COMPANY)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('unseal round-trips the p12 and passphrase; describe exposes no secrets', async () => {
    await svc.store(COMPANY, valid, PASS);
    const u = await svc.unseal(COMPANY);
    expect(u.p12.equals(valid)).toBe(true);
    expect(u.passphrase).toBe(PASS);
    const d = JSON.stringify(await svc.describe(COMPANY));
    expect(d).not.toContain(PASS);
    expect(d).not.toMatch(/payload_encrypted|wrapped_data_key|p12/);
  });
});
