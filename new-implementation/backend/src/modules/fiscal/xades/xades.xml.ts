import { el, txt, Xml } from '../ubl/ubl.xml';
import { ALG, ChainCertificate, POLICY_DIGEST_SHA256_B64, POLICY_IDENTIFIER, SIGNER_ROLE } from './xades.types';

/**
 * Writers of the ds:Signature parts, mirroring DIAN's signed example CreditNote.xml and anexo 6.5.10
 * (DC01-DC56). Compact output, every dynamic value escaped by `el`/`txt`. The ds and xades prefixes
 * are bound on the document root by the T-04 builders, so they are not redeclared here.
 */

export interface SignatureIds {
  signature: string;
  reference0: string;
  keyInfo: string;
  signedProperties: string;
  signatureValue: string;
}

export const signatureIds = (uuid: string): SignatureIds => ({
  signature: `xmldsig-${uuid}`,
  reference0: `xmldsig-${uuid}-ref0`,
  keyInfo: `xmldsig-${uuid}-keyinfo`,
  signedProperties: `xmldsig-${uuid}-signedprops`,
  signatureValue: `xmldsig-${uuid}-sigvalue`,
});

const digestMethod = (): Xml => el('ds:DigestMethod', { Algorithm: ALG.sha256 });
const digestValue = (b64: string): Xml => txt('ds:DigestValue', b64);

/** DC17-DC19. 10.5.2 asks for the whole chain here; DIAN's example and DC19 (1..1) show only the leaf. VERIFY (spike sent the chain). */
export const keyInfoXml = (ids: SignatureIds, chain: ChainCertificate[]): Xml =>
  el('ds:KeyInfo', { Id: ids.keyInfo }, el('ds:X509Data', undefined, ...chain.map((c) => txt('ds:X509Certificate', c.base64))));

/** DC22-DC56. One xades:Cert per chain certificate, as DIAN's example; DC25 requires at least three in production. */
export function signedPropertiesXml(ids: SignatureIds, chain: ChainCertificate[], signingTime: string): Xml {
  const certs = chain.map((c) =>
    el(
      'xades:Cert',
      undefined,
      el('xades:CertDigest', undefined, digestMethod(), digestValue(c.digestB64)),
      el('xades:IssuerSerial', undefined, txt('ds:X509IssuerName', c.issuerName), txt('ds:X509SerialNumber', c.serialNumber)),
    ),
  );
  const policy = el(
    'xades:SignaturePolicyId',
    undefined,
    // 10.10 also names a Description; DIAN's examples omit it or leave it empty, and it is optional in XAdES. VERIFY.
    el('xades:SigPolicyId', undefined, txt('xades:Identifier', POLICY_IDENTIFIER)),
    el('xades:SigPolicyHash', undefined, digestMethod(), digestValue(POLICY_DIGEST_SHA256_B64)),
  );
  return el(
    'xades:SignedProperties',
    { Id: ids.signedProperties },
    el(
      'xades:SignedSignatureProperties',
      undefined,
      txt('xades:SigningTime', signingTime),
      el('xades:SigningCertificate', undefined, ...certs),
      el('xades:SignaturePolicyIdentifier', undefined, policy),
      el('xades:SignerRole', undefined, el('xades:ClaimedRoles', undefined, txt('xades:ClaimedRole', SIGNER_ROLE))),
    ),
  );
}

export interface ReferenceDigests {
  document: string;
  keyInfo: string;
  signedProperties: string;
}

/** DC02-DC15: exactly three references (10.9), c14n 2001 + rsa-sha256 (10.6/10.7). */
export function signedInfoXml(ids: SignatureIds, d: ReferenceDigests): Xml {
  const ref = (attrs: Record<string, string>, digest: string, transform?: string): Xml =>
    el(
      'ds:Reference',
      attrs,
      transform && el('ds:Transforms', undefined, el('ds:Transform', { Algorithm: transform })),
      digestMethod(),
      digestValue(digest),
    );
  return el(
    'ds:SignedInfo',
    undefined,
    el('ds:CanonicalizationMethod', { Algorithm: ALG.c14n }),
    el('ds:SignatureMethod', { Algorithm: ALG.rsaSha256 }),
    ref({ Id: ids.reference0, URI: '' }, d.document, ALG.enveloped),
    ref({ URI: `#${ids.keyInfo}` }, d.keyInfo),
    ref({ Type: ALG.signedPropertiesType, URI: `#${ids.signedProperties}` }, d.signedProperties),
  );
}

export function signatureXml(ids: SignatureIds, parts: { signedInfo: Xml; keyInfo: Xml; signedProperties: Xml; value: string }): Xml {
  return el(
    'ds:Signature',
    { Id: ids.signature },
    parts.signedInfo,
    txt('ds:SignatureValue', parts.value, { Id: ids.signatureValue }),
    parts.keyInfo,
    el('ds:Object', undefined, el('xades:QualifyingProperties', { Target: `#${ids.signature}` }, parts.signedProperties)),
  );
}
