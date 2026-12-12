import { fakeSigning, makeChainP12 } from '../xades/xades.test-data.spec-util';
import { DianClient } from './dian.client';
import { DianFaultError, DianTransportError } from './dian.errors';
import * as t from './dian.test-data.spec-util';
import { DianCallContext, DianTransport } from './dian.types';

/** A local fake DIAN and SYNTHETIC answers; nothing leaves the host. */
const CTX: DianCallContext = {
  companyId: 'company',
  environment: 'habilitacion',
  actor: 'test',
};
const ZIP = {
  fileName: 'z08001972680002600000001.zip',
  content: Buffer.from('PK-synthetic'),
};

describe('DianClient', () => {
  let p12: Buffer;
  let dian: Awaited<ReturnType<typeof t.fakeDian>>;
  let answer: { status?: number; body: string } | null;

  beforeAll(async () => {
    p12 = makeChainP12();
    dian = await t.fakeDian(() => answer);
  });
  afterAll(() => dian.close());
  beforeEach(() => {
    dian.received.length = 0;
  });

  const make = (transport: DianTransport = {}) => {
    const { signing, rows } = fakeSigning(p12);
    return {
      client: new DianClient(signing, { fetch: dian.fetch, ...transport }),
      rows,
    };
  };

  it('sends a signed test set: headers, parameters and one log row', async () => {
    answer = { body: t.RECEIVED };
    const { client, rows } = make();
    await expect(client.sendTestSet(CTX, 'set-1', ZIP)).resolves.toMatchObject({
      outcome: 'received',
      zipKey: t.ZIP_KEY,
    });
    const [{ headers, body }] = dian.received;
    expect(headers['content-type']).toBe(
      'application/soap+xml;charset=UTF-8;action="http://wcf.dian.colombia/IWcfDianCustomerServices/SendTestSetAsync"',
    );
    expect(body).toContain(`<wcf:fileName>${ZIP.fileName}</wcf:fileName>`);
    expect(body).toContain(
      `<wcf:contentFile>${ZIP.content.toString('base64')}</wcf:contentFile>`,
    );
    expect(body).toContain('<wcf:testSetId>set-1</wcf:testSetId>');
    expect(t.verifiesWithXmlCrypto(body, t.tokenCert(body))).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'system',
      actor: 'test',
      document_ref: ZIP.fileName,
    });
  });

  it('writes one log row and a fresh signature for every poll', async () => {
    answer = { body: t.zipStatusResponse(t.PENDING) };
    let clock = Date.parse('2026-12-12T12:00:00Z');
    const { client, rows } = make({ now: () => new Date((clock += 8000)) });
    await client.getStatusZip(CTX, t.ZIP_KEY);
    answer = { body: t.zipStatusResponse(t.SET_ACCEPTED) };
    await expect(client.getStatusZip(CTX, t.ZIP_KEY)).resolves.toMatchObject([
      { outcome: 'accepted' },
    ]);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.authorization_id)).size).toBe(2);
    expect(new Set(rows.map((r) => r.payload_sha256)).size).toBe(2);
    expect(rows.map((r) => r.document_ref)).toEqual([t.ZIP_KEY, t.ZIP_KEY]);
    expect(dian.received[0].body).toContain(
      `<wcf:trackId>${t.ZIP_KEY}</wcf:trackId>`,
    );
    expect(dian.received[0].body).toContain(
      '<wsu:Created>2026-12-12T12:00:08.000Z</wsu:Created>',
    );
  });

  it('sendBillSync returns the rejection with its rules as a result, not an exception', async () => {
    answer = { body: t.billSyncResponse(t.REJECTED) };
    const { client } = make();
    const status = await client.sendBillSync(
      { ...CTX, documentRef: 'SETP1' },
      ZIP,
    );
    expect(status).toMatchObject({
      outcome: 'rejected',
      errorMessages: t.REJECTED.rules,
    });
    expect(dian.received[0].body).not.toContain('testSetId');
  });

  it('refuses SendTestSetAsync outside habilitacion before signing anything', async () => {
    const { client, rows } = make();
    await expect(
      client.sendTestSet({ ...CTX, environment: 'produccion' }, 's', ZIP),
    ).rejects.toThrow('habilitacion');
    expect(rows).toHaveLength(0);
    expect(dian.received).toHaveLength(0);
  });

  it('reports a SOAP fault, an HTTP error, a timeout and a network failure apart, without request data', async () => {
    const fail = async (transport: DianTransport = {}) =>
      make(transport)
        .client.sendTestSet(CTX, 'secret-set-id', ZIP)
        .then(
          () => {
            throw new Error('expected a failure');
          },
          (e: Error) => e,
        );
    answer = { status: 500, body: t.faultResponse };
    const fault = await fail();
    expect(fault).toBeInstanceOf(DianFaultError);
    answer = { status: 502, body: 'bad gateway' };
    const http = await fail();
    expect(http).toMatchObject({ kind: 'http', httpStatus: 502 });
    answer = null;
    const timeout = await fail({ timeoutMs: 200 });
    expect(timeout).toMatchObject({ kind: 'timeout' });
    const network = await fail({
      fetch: () =>
        Promise.reject(
          Object.assign(new TypeError('fetch failed'), {
            cause: { code: 'ECONNREFUSED' },
          }),
        ),
    });
    expect(network).toMatchObject({ kind: 'network' });
    expect(network.message).toContain('ECONNREFUSED');
    for (const e of [http, timeout, network])
      expect(e).toBeInstanceOf(DianTransportError);
    for (const e of [fault, http, timeout, network]) {
      expect(`${e.message}${e.stack}`).not.toContain('secret-set-id');
      expect(e.message).not.toContain(ZIP.content.toString('base64'));
    }
  });
});
