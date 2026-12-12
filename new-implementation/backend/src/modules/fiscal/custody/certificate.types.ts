/** SPEC-FISC-004 T-02 / ADR-007. Shapes first: the entity, parser and service derive from these. */

export type CertificateStatus = 'active' | 'revoked';

/** Plaintext metadata extracted from the leaf certificate (the one matching the private key). Safe to return. */
export interface CertificateMetadata {
  subject: string;
  serial: string;
  fingerprint_sha256: string;
  not_before: Date;
  not_after: Date;
}

/** What `describe` returns: metadata plus lifecycle, never ciphertext, wrapped key or passphrase. */
export interface CertificateDescription extends CertificateMetadata {
  status: CertificateStatus;
  created_at: Date;
  updated_at: Date;
}

/** The JSON sealed in ONE envelope per row. Exists in memory only while a signing operation runs. */
export interface CertificatePayload {
  p12: string; // base64 of the PKCS#12 file
  passphrase: string;
}

/** What `unseal` hands to the future SigningService (T-03). Internal: no controller exposes it. */
export interface UnsealedCertificate {
  p12: Buffer;
  passphrase: string;
}
