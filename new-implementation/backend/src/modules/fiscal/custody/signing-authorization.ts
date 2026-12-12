import { BadRequestException } from '@nestjs/common';
import { SIGNING_KINDS, SigningAuthorization } from './signing.types';

/** Returns a trimmed copy or throws; runs BEFORE anything is unsealed. Messages never echo input. */
export function validateAuthorization(auth: unknown): SigningAuthorization {
  const a = auth as Partial<SigningAuthorization> | null | undefined;
  const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max ? v.trim() : null);
  const authorizationId = str(a?.authorizationId, 64);
  const actor = str(a?.actor, 128);
  const kind = SIGNING_KINDS.find((k) => k === a?.kind);
  const documentRef = a?.documentRef === undefined ? undefined : str(a.documentRef, 128);
  if (!authorizationId || !actor || !kind || documentRef === null) {
    throw new BadRequestException('Signing requires a valid authorization (authorizationId, actor, kind)');
  }
  return { authorizationId, actor, kind, ...(documentRef ? { documentRef } : {}) };
}
