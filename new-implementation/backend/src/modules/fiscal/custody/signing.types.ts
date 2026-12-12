/** SPEC-FISC-004 T-03 / ADR-007 controls 2-4. Shapes first: the entity, validator and service derive from these. */

export const SIGNING_KINDS = ['api', 'agent_confirmation', 'system'] as const;
export type SigningKind = (typeof SIGNING_KINDS)[number];

/**
 * Control 3: no signature without an authorization. The caller names who/what authorised this
 * signature. NOTHING validates `authorizationId` against a registry yet (SPEC-FISC-004 T-10);
 * today it is only checked for shape and recorded in the non-repudiation log.
 */
export interface SigningAuthorization {
  authorizationId: string; // non-empty after trim, max 64
  actor: string; // non-empty, max 128
  kind: SigningKind;
  documentRef?: string; // max 128 when present
}

export interface SignatureResult {
  signature: Buffer; // RSA-SHA256, PKCS#1 v1.5
  certificateChain: Buffer[]; // DER, leaf first, public certificates only
  fingerprint: string; // sha256 hex of the leaf certificate
}
