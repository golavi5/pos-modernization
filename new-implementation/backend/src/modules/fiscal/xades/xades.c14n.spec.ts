import { readFileSync } from 'fs';
import { join } from 'path';
import { byId, canonicalize, idPath, parseXml, SIGNED_INFO_PATH } from './xades.c14n';
import { certsIn, digestValues, rsaVerify, sha256 } from './xades.test-data.spec-util';

/**
 * Cross-check of the canonicalization and transforms on real DIAN data: DIAN's own signed examples
 * (ubl/fixtures, see PROVENANCE.md) must reproduce their DigestValues and verify their SignatureValue.
 */
describe.each(['CreditNote.xml', 'DebitNote.xml'])("DIAN's signed example %s", (file) => {
  const xml = readFileSync(join(__dirname, '../ubl/fixtures', file), 'utf8');

  it('reproduces the three reference digests and verifies the signature value', () => {
    const doc = parseXml(xml);
    const stripped = parseXml(xml);
    const signature = stripped.getElementsByTagName('ds:Signature')[0];
    signature.parentNode!.removeChild(signature);
    const referenced = [...xml.matchAll(/<ds:Reference[^>]* URI="#([^"]+)"/g)].map((m) => m[1]);
    const computed = [
      canonicalize(stripped, stripped.documentElement),
      ...referenced.map((id) => canonicalize(doc, byId(doc, id), idPath(id))),
    ].map(sha256);
    expect(computed).toEqual(digestValues(xml));

    const signedInfo = canonicalize(doc, doc.getElementsByTagName('ds:SignedInfo')[0], SIGNED_INFO_PATH);
    expect(rsaVerify(signedInfo, xml, certsIn(xml)[0])).toBe(true);
  });
});
