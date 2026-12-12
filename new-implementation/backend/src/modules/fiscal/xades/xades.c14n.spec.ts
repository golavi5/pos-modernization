import { createHash, verify } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { describeChain } from './xades.certs';
import { byId, canonicalize, idPath, parseXml, SIGNED_INFO_PATH } from './xades.c14n';
import { certsIn, digestValues } from './xades.test-data.spec-util';

/**
 * Cross-check of the canonicalization and transforms on real DIAN data: DIAN's own signed examples
 * (ubl/fixtures, see PROVENANCE.md) must reproduce their DigestValues and verify their SignatureValue.
 */
describe.each(['CreditNote.xml', 'DebitNote.xml', 'Consumidor Final.xml'])("DIAN's signed example %s", (file) => {
  const xml = readFileSync(join(__dirname, '../ubl/fixtures', file), 'utf8');

  it('reproduces the three reference digests and verifies the signature value', () => {
    const doc = parseXml(xml);
    const stripped = parseXml(xml);
    const signature = stripped.getElementsByTagName('ds:Signature')[0];
    signature.parentNode!.removeChild(signature);
    const referenced = [...xml.matchAll(/<ds:Reference[^>]* URI="#([^"]+)"/g)].map((m) => m[1]);
    // Each Reference declares its own DigestMethod: sha256 in the notes, sha384 in the invoice.
    const algorithms = [...xml.slice(0, xml.indexOf('</ds:SignedInfo>')).matchAll(/<ds:DigestMethod Algorithm="[^"]*#(sha\d+)"/g)].map((m) => m[1]);
    const computed = [
      canonicalize(stripped, stripped.documentElement),
      ...referenced.map((id) => canonicalize(doc, byId(doc, id), idPath(id))),
    ].map((bytes, i) => createHash(algorithms[i]).update(bytes).digest('base64'));
    expect(computed).toEqual(digestValues(xml));

    const signedInfo = canonicalize(doc, doc.getElementsByTagName('ds:SignedInfo')[0], SIGNED_INFO_PATH);
    const method = /<ds:SignatureMethod Algorithm="[^"]*#rsa-(sha\d+)"/.exec(xml)![1];
    const value = Buffer.from(/<ds:SignatureValue[^>]*>([^<]+)</.exec(xml)![1], 'base64');
    expect(verify(method, signedInfo, certsIn(xml)[0].publicKey, value)).toBe(true);
  });
});

/** DC26-DC32: the fields we derive from a real CA-issued certificate equal what DIAN's example wrote for it. */
describe("describeChain on the leaf certificate of DIAN's signed examples", () => {
  it.each(['CreditNote.xml', 'DebitNote.xml'])('reproduces the first xades:Cert of %s', (file) => {
    const xml = readFileSync(join(__dirname, '../ubl/fixtures', file), 'utf8');
    const tag = (name: string) => new RegExp(`<${name}>([^<]*)<`).exec(xml.slice(xml.indexOf('<xades:Cert>')))![1];
    const [leaf] = describeChain([certsIn(xml)[0].raw]);
    expect([leaf.digestB64, leaf.issuerName, leaf.serialNumber]).toEqual([tag('ds:DigestValue'), tag('ds:X509IssuerName'), tag('ds:X509SerialNumber')]);
  });
});
