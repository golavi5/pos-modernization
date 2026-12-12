import { SigningAuthorization } from '../custody/signing.types';

/**
 * SPEC-FISC-004 T-05. Shapes and DIAN literals of the XAdES-EPES enveloped signature (anexo 10 and
 * the ds:Signature table 6.5.10 DC01-DC56). Nothing here is stored, sent or exposed: the signer is
 * a provider with no controller, and emission wiring is T-06/T-10.
 */

/** Algorithm URIs. Each is the value the anexo (or DIAN's signed example) declares; sources inline. */
export const ALG = {
  /** 10.7 / DC03: Canonical XML 1.0 (omits comments), for SignedInfo AND the implicit transform of every reference. */
  c14n: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  /** 10.6 / DC04 (recommended). */
  rsaSha256: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  /** DC08/DC28: DigestMethod of the references and CertDigest, as DIAN's CreditNote example (its invoice example uses sha384). */
  sha256: 'http://www.w3.org/2001/04/xmlenc#sha256',
  /** 10.9 / DC07: the only declared transform (document reference). */
  enveloped: 'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
  /** DIAN example: Type of the SignedProperties reference. */
  signedPropertiesType: 'http://uri.etsi.org/01903#SignedProperties',
} as const;

/**
 * 10.10 gives the v2 identifier. DIAN's toolbox examples write either /v1/ (21 files) or /v2/ (13) in this
 * field; the 2026-11 spike sent v2 and DIAN habilitacion accepted it, so v2 follows the anexo.
 */
export const POLICY_IDENTIFIER = 'https://facturaelectronica.dian.gov.co/politicadefirma/v2/politicadefirmav2.pdf';
/**
 * SHA-256 (base64) of the policy PDF, copied from DIAN's own signed example CreditNote.xml (SigPolicyHash)
 * and confirmed against the PDF by the spike (docs/superpowers/specs/2026-11-09-fisc-001-signing-spike-plan.md).
 * VERIFY: some v2-URL examples carry a different, sha384 value (10.10 lists only sha256/sha512).
 */
export const POLICY_DIGEST_SHA256_B64 = 'dMoMvtcG5aIzgYo0tIsSQeVJBDnUnfSOfBpxXrmor0Y=';
/** 10.12: 'supplier' when the Obligado a Facturar signs, 'third party' for a Proveedor Tecnologico. VERIFY: spike and DIAN's examples use 'supplier'. */
export const SIGNER_ROLE = 'supplier';

export interface XadesSigningContext {
  companyId: string;
  auth: SigningAuthorization;
  /** Overrides `auth.documentRef` for the signing log. */
  documentRef?: string;
  /** Signing moment (DC24: format xsd:dateTime in Colombian time, must not be after DIAN's clock). Default: now. */
  now?: Date;
}

export interface XadesSignResult {
  /** Exactly the bytes to send: the T-04 document with SIGNATURE_SLOT replaced by the ds:Signature. */
  signedXml: string;
  /** Id attribute of ds:Signature (xmldsig-{uuid}). */
  signatureId: string;
  signingTime: string;
  /** sha256 hex of the leaf certificate, as in the signing log. */
  certificateFingerprint: string;
}

/** One certificate of the chain returned by SigningService, with the XAdES fields derived from it. */
export interface ChainCertificate {
  base64: string;
  digestB64: string;
  /** DC31 X509IssuerName (RFC 4514 style, as written by the example). */
  issuerName: string;
  /** DC32 X509SerialNumber, decimal. */
  serialNumber: string;
}
