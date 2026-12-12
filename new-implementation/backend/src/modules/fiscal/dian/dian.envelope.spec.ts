import { createSign, generateKeyPairSync, verify } from 'crypto';
import { parseXml, sha256B64 } from '../xades/xades.c14n';
import {
  certsIn,
  fakeSigning,
  makeChainP12,
} from '../xades/xades.test-data.spec-util';
import * as c from './dian.constants';
import { prepareEnvelope } from './dian.envelope';
import * as t from './dian.test-data.spec-util';

const CREATED = new Date('2026-12-12T20:30:10.123Z');
const URL_TO = c.DIAN_ENDPOINTS.habilitacion;

describe('DIAN request envelope', () => {
  let xml: string;
  let leaf: Buffer;

  beforeAll(async () => {
    const { signing } = fakeSigning(makeChainP12());
    let prepared: ReturnType<typeof prepareEnvelope>;
    const r = await signing.signPrepared(
      'company',
      { kind: 'system', authorizationId: 'dian:test', actor: 'test' },
      (chain) => {
        leaf = chain[0];
        prepared = prepareEnvelope(
          {
            operation: 'SendTestSetAsync',
            url: URL_TO,
            id: 'abc',
            created: CREATED,
            params: [
              ['fileName', 'z&<1>.zip'],
              ['testSetId', 'set-1'],
            ],
          },
          leaf,
        );
        return prepared.signedInfo;
      },
    );
    xml = prepared!.assemble(r.signature.toString('base64'));
  });

  it('has the anexo structure: 60 s Timestamp, leaf token, signed wsa:To, action and escaped parameters', () => {
    const doc = parseXml(xml);
    const one = (ns: string, name: string) => {
      const found = doc.getElementsByTagNameNS(ns, name);
      expect(found.length).toBe(1);
      return found[0];
    };
    expect(one(c.NS_WSU, 'Created').textContent).toBe(
      '2026-12-12T20:30:10.123Z',
    );
    expect(one(c.NS_WSU, 'Expires').textContent).toBe(
      '2026-12-12T20:31:10.123Z',
    );
    expect(one(c.NS_WSSE, 'BinarySecurityToken').textContent).toBe(
      leaf.toString('base64'),
    );
    expect(
      one(c.NS_WSSE, 'BinarySecurityToken').getAttribute('ValueType'),
    ).toBe(c.X509V3);
    expect(one(c.NS_WSA, 'To').textContent).toBe(URL_TO);
    expect(one(c.NS_WSA, 'Action').textContent).toBe(
      'http://wcf.dian.colombia/IWcfDianCustomerServices/SendTestSetAsync',
    );
    expect(one(c.NS_DS, 'Reference').getAttribute('URI')).toBe(
      `#${one(c.NS_WSA, 'To').getAttributeNS(c.NS_WSU, 'Id')}`,
    );
    expect(
      one(c.NS_DS, 'CanonicalizationMethod').getAttribute('Algorithm'),
    ).toBe(c.EXC_C14N);
    expect(one(c.NS_DS, 'SignatureMethod').getAttribute('Algorithm')).toBe(
      c.RSA_SHA256,
    );
    expect(one(c.NS_WSSE, 'Reference').getAttribute('URI')).toBe(
      `#${one(c.NS_WSSE, 'BinarySecurityToken').getAttributeNS(c.NS_WSU, 'Id')}`,
    );
    expect(one(c.NS_WCF, 'fileName').textContent).toBe('z&<1>.zip');
    expect(one(c.NS_WCF, 'testSetId').textContent).toBe('set-1');
  });

  it('verifies with xml-crypto using the public leaf, and not with another key', () => {
    const [cert] = certsIn(`<ds:X509Certificate>${leaf.toString('base64')}<`);
    expect(t.tokenCert(xml).fingerprint256).toBe(cert.fingerprint256);
    expect(t.verifiesWithXmlCrypto(xml, cert)).toBe(true);
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const other = createSign('sha256').update('x').sign(privateKey);
    const swapped = xml.replace(
      /<ds:SignatureValue>[^<]+</,
      `<ds:SignatureValue>${other.toString('base64')}<`,
    );
    expect(t.verifiesWithXmlCrypto(swapped, cert)).toBe(false);
  });

  it('libxml2 exclusive C14N gives the same digest of wsa:To and the same signed bytes', async () => {
    const digest = /<ds:DigestValue>([^<]+)</.exec(xml)![1];
    expect(sha256B64(await t.libxmlExcC14n(xml, 'wsa:To'))).toBe(digest);
    const signedInfo = await t.libxmlExcC14n(xml, 'ds:SignedInfo');
    const value = Buffer.from(
      /<ds:SignatureValue>([^<]+)</.exec(xml)![1],
      'base64',
    );
    expect(
      verify('sha256', signedInfo, t.tokenCert(xml).publicKey, value),
    ).toBe(true);
  });

  it.each([
    [
      'the signed address',
      (s: string) =>
        s.replace(`>${URL_TO}</wsa:To>`, '>https://evil.invalid/</wsa:To>'),
    ],
    [
      'the digest',
      (s: string) =>
        s.replace(
          /<ds:DigestValue>./,
          (m) => `<ds:DigestValue>${m.endsWith('A') ? 'B' : 'A'}`,
        ),
    ],
  ])('tampering with %s breaks the signature', (_label, tamper) => {
    const changed = tamper(xml);
    expect(changed).not.toBe(xml);
    expect(t.verifiesWithXmlCrypto(changed, t.tokenCert(xml))).toBe(false);
  });
});
