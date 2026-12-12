import { Injectable } from '@nestjs/common';
import { SigningService } from '../custody/signing.service';
import { colombiaStamp } from '../ubl/ubl.format';
import { SIGNATURE_SLOT } from '../ubl/ubl.types';
import { byId, canonicalize, idPath, parseXml, sha256B64, SIGNED_INFO_PATH } from './xades.c14n';
import { describeChain } from './xades.certs';
import { XadesSignResult, XadesSigningContext } from './xades.types';
import { keyInfoXml, SignatureIds, signatureIds, signatureXml, signedInfoXml, signedPropertiesXml } from './xades.xml';

/** xsd:dateTime with milliseconds and the Colombian offset, as DIAN's example writes it (DC24, 10.11). */
export function signingTimeOf(now: Date): string {
  const { date, time } = colombiaStamp(now);
  return `${date}T${time.replace('-05:00', `.${String(now.getUTCMilliseconds()).padStart(3, '0')}-05:00`)}`;
}

/** Id suffix derived from the document digest: the same document always gets the same Ids (no randomness). */
const uuidFrom = (digestB64: string): string =>
  Buffer.from(digestB64, 'base64').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');

interface Unsigned {
  ids: SignatureIds;
  signedXml: (signature: string) => string;
  keyInfo: string;
  signedProperties: string;
  signedInfo: string;
  signingTime: string;
}

/**
 * SPEC-FISC-004 T-05: XAdES-EPES enveloped signature of the unsigned UBL of T-04. The private key
 * never enters this class: it canonicalizes and digests, and SigningService signs the canonical
 * SignedInfo (one call, one signing-log row). Not wired into emission yet (T-06/T-10).
 */
@Injectable()
export class XadesSigner {
  constructor(private readonly signing: SigningService) {}

  async signUblDocument(unsignedXml: string, ctx: XadesSigningContext): Promise<XadesSignResult> {
    const parts = unsignedXml.split(SIGNATURE_SLOT);
    if (parts.length !== 2) throw new Error('the signature slot must appear exactly once');
    const doc = parseXml(unsignedXml);
    // Enveloped-signature transform (DC07): with the empty slot, the document IS the document minus its signature.
    const documentDigest = sha256B64(canonicalize(doc, doc.documentElement));
    const slot = (signature: string): string =>
      SIGNATURE_SLOT.replace('></ext:ExtensionContent>', () => `>${signature}</ext:ExtensionContent>`);

    const signingTime = signingTimeOf(ctx.now ?? new Date());
    let prepared: Unsigned | undefined;
    const auth = { ...ctx.auth, ...(ctx.documentRef === undefined ? {} : { documentRef: ctx.documentRef }) };
    const result = await this.signing.signPrepared(ctx.companyId, auth, (chain) => {
      prepared = this.prepare(documentDigest, describeChain(chain), signingTime, (s) => parts[0] + slot(s) + parts[1]);
      const unsignedValue = parseXml(prepared.signedXml(this.assemble(prepared, '')));
      const signedInfo = unsignedValue.getElementsByTagName('ds:SignedInfo')[0];
      return canonicalize(unsignedValue, signedInfo, SIGNED_INFO_PATH);
    });
    const p = prepared!;
    return {
      signedXml: p.signedXml(this.assemble(p, result.signature.toString('base64'))),
      signatureId: p.ids.signature,
      signingTime,
      certificateFingerprint: result.fingerprint,
    };
  }

  private assemble(p: Unsigned, value: string): string {
    return signatureXml(p.ids, { signedInfo: p.signedInfo, keyInfo: p.keyInfo, signedProperties: p.signedProperties, value });
  }

  /** Digests KeyInfo and SignedProperties in the context of the final document (they inherit its namespaces). */
  private prepare(documentDigest: string, chain: ReturnType<typeof describeChain>, signingTime: string, signedXml: Unsigned['signedXml']): Unsigned {
    const ids = signatureIds(uuidFrom(documentDigest));
    const keyInfo = keyInfoXml(ids, chain);
    const signedProperties = signedPropertiesXml(ids, chain, signingTime);
    const draft = parseXml(signedXml(signatureXml(ids, { signedInfo: '', keyInfo, signedProperties, value: '' })));
    const digestOf = (id: string): string => sha256B64(canonicalize(draft, byId(draft, id), idPath(id)));
    const signedInfo = signedInfoXml(ids, { document: documentDigest, keyInfo: digestOf(ids.keyInfo), signedProperties: digestOf(ids.signedProperties) });
    return { ids, keyInfo, signedProperties, signedInfo, signedXml, signingTime };
  }
}
