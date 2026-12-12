import { X509Certificate } from 'crypto';
import { buildCreditNoteXml } from '../ubl/credit-note.builder';
import { buildInvoiceXml } from '../ubl/invoice.builder';
import * as d from '../ubl/ubl.test-data.spec-util';
import { SIGNATURE_SLOT } from '../ubl/ubl.types';
import { validateSigned } from '../ubl/xsd-validator.spec-util';
import { signingTimeOf, XadesSigner } from './xades.signer';
import * as t from './xades.test-data.spec-util';

const invoice = () => buildInvoiceXml(d.invoice([d.LINE_19, d.LINE_DISCOUNT]), d.CTX, d.extras(), d.NOW);
const creditNote = () => buildCreditNoteXml(d.creditNote([d.LINE_19]), d.CTX, d.extras(), d.NOW);
const DOCS = [
  ['invoice', 'Invoice', invoice],
  ['credit note', 'CreditNote', creditNote],
] as const;

describe('XadesSigner', () => {
  const p12 = t.makeChainP12();
  const setup = () => {
    const { signing, rows } = t.fakeSigning(p12);
    return { signer: new XadesSigner(signing), rows };
  };
  const sign = (signer: XadesSigner, xml: string) => signer.signUblDocument(xml, { companyId: t.COMPANY, auth: t.AUTH, now: d.NOW });

  describe.each(DOCS)('%s', (_name, kind, build) => {
    const built = build();
    let xml: string;
    let cert: X509Certificate;
    beforeAll(async () => {
      xml = (await sign(setup().signer, built.xml)).signedXml;
      cert = t.certsIn(xml)[0];
    });

    it('validates against the DIAN XSDs with the real signature in the slot', async () => {
      expect(await validateSigned(xml, kind)).toEqual([]);
    });

    it('has the anexo structure: 3 references, chain in KeyInfo and SigningCertificate, policy, role, time', () => {
      expect(t.digestValues(xml)).toHaveLength(3);
      expect(t.certsIn(xml)).toHaveLength(3);
      expect(xml.match(/<xades:Cert>/g)).toHaveLength(3);
      expect(xml).toContain('<xades:SigningTime>2026-12-12T15:30:10.000-05:00</xades:SigningTime>');
      expect(xml).toContain('politicadefirma/v2/politicadefirmav2.pdf');
      expect(xml).toContain('<xades:ClaimedRole>supplier</xades:ClaimedRole>');
      expect(xml).toContain('1.2.840.113549.1.9.1=#160f');
      expect(xml).toContain(`<ds:X509SerialNumber>${BigInt('0x0a1b2c3d4e5f60718293')}</ds:X509SerialNumber>`);
      expect(xml).toContain('O=Test\\, Org &amp; \\&quot;SCD\\&quot;');
    });

    it('verifies with xml-crypto (all three references and SignedInfo)', () => {
      expect(t.checkWithXmlCrypto(xml, cert)).toBe(true);
    });

    it('matches libxml2 canonicalization of the document, KeyInfo, SignedProperties and SignedInfo', async () => {
      const [doc, keyInfo, signedProperties] = t.digestValues(xml);
      expect(t.sha256(await t.libxmlC14n(built.xml))).toBe(doc);
      expect(t.sha256(await t.libxmlC14n(t.standaloneFragment(xml, 'ds:KeyInfo')))).toBe(keyInfo);
      expect(t.sha256(await t.libxmlC14n(t.standaloneFragment(xml, 'xades:SignedProperties')))).toBe(signedProperties);
      expect(t.rsaVerify(await t.libxmlC14n(t.standaloneFragment(xml, 'ds:SignedInfo')), xml, cert)).toBe(true);
    });

    it.each([
      ['the document', 'ADQUIRIENTE DE EJEMPLO', 'ADQUIRIENTE DE EJEMPLQ'],
      ['the CUFE/CUDE', built.uuid, built.uuid.replace(/.$/, (c) => (c === '0' ? '1' : '0'))],
      ['KeyInfo (an intermediate certificate)', 'second certificate', ''],
      ['SignedProperties', '15:30:10.000-05:00', '15:30:11.000-05:00'],
      ['SignedInfo', 'URI=""', 'URI="" Extra="1"'],
    ])('fails verification after changing %s', (what, from, to) => {
      let tampered = xml.replace(from, to);
      if (what.startsWith('KeyInfo')) {
        const second = [...xml.matchAll(/<ds:X509Certificate>([^<]+)</g)][1][1];
        tampered = xml.replace(second, `${second.slice(0, -8)}${second.at(-8) === 'A' ? 'B' : 'A'}${second.slice(-7)}`);
      }
      expect(tampered).not.toBe(xml);
      expect(t.checkWithXmlCrypto(tampered, cert)).toBe(false);
    });

    it('only fills the slot: the rest of the document, sts:DianExtensions and the CUFE/CUDE are unchanged', () => {
      const [before, after] = built.xml.split(SIGNATURE_SLOT);
      expect(xml.startsWith(before)).toBe(true);
      expect(xml.endsWith(after)).toBe(true);
      expect(xml).toContain(`>${built.uuid}</cbc:UUID>`);
      expect(xml.match(/<sts:DianExtensions>/g)).toHaveLength(1);
      expect(xml.match(/<ds:Signature /g)).toHaveLength(1);
    });
  });

  it('is deterministic for the same input, moment and key', async () => {
    const { xml } = invoice();
    const [a, b] = [await sign(setup().signer, xml), await sign(setup().signer, xml)];
    expect(a).toEqual(b);
  });

  it('writes exactly one log row per document, with the hash of the canonical SignedInfo and the documentRef', async () => {
    const { signer, rows } = setup();
    const r = await signer.signUblDocument(invoice().xml, { companyId: t.COMPANY, auth: t.AUTH, documentRef: 'SETP990058987' });
    expect(rows).toHaveLength(1);
    const signedInfo = await t.libxmlC14n(t.standaloneFragment(r.signedXml, 'ds:SignedInfo'));
    expect(Buffer.from(rows[0].payload_sha256, 'hex').toString('base64')).toBe(t.sha256(signedInfo));
    expect(rows[0]).toMatchObject({ document_ref: 'SETP990058987', authorization_id: 'sale-7', certificate_fingerprint: r.certificateFingerprint });
  });

  it('refuses without a valid authorization: nothing is returned and nothing is logged', async () => {
    const { signer, rows } = setup();
    const auth = { ...t.AUTH, authorizationId: ' ' };
    await expect(signer.signUblDocument(invoice().xml, { companyId: t.COMPANY, auth })).rejects.toThrow('valid authorization');
    expect(rows).toHaveLength(0);
  });

  it.each([
    ['is missing', (x: string) => x.replace(SIGNATURE_SLOT, '')],
    ['appears twice', (x: string) => x.replace(SIGNATURE_SLOT, () => SIGNATURE_SLOT + SIGNATURE_SLOT)],
    ['comes with a DTD', (x: string) => x.replace('?>', '?><!DOCTYPE x [<!ENTITY e "y">]>')],
  ])('signs nothing when the slot %s', async (_n, change) => {
    const { signer, rows } = setup();
    await expect(sign(signer, change(invoice().xml))).rejects.toThrow();
    expect(rows).toHaveLength(0);
  });

  it('writes the signing time in Colombian time with milliseconds', () => {
    expect(signingTimeOf(new Date('2027-01-01T03:04:05.007Z'))).toBe('2026-12-31T22:04:05.007-05:00');
  });
});
