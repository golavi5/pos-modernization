/**
 * File names of anexo 6.5.7 (XML) and 6.5.8 (ZIP): prefix + NIT without DV (10, zero-padded) +
 * provider code (3) + year (2) + send counter (8 hex, zero-padded). The provider code of software
 * propio is 000 (6.5.7 notes). The counter restarts every 1 January and is the caller's: nothing
 * is persisted here (T-07/T-10).
 *
 * VERIFY: 6.5.7 says the counter is hexadecimal, but its own example writes the eleventh invoice
 * as 00000011 (decimal). The stated rule (hexadecimal) is followed. Both agree up to 9. The examples
 * also capitalise some prefixes (`Fv`, `Z`); the lower case of the format rows is written here.
 */

const SOFTWARE_PROPIO = '000';

export interface DianFileSequence {
  nit: string;
  /** Four-digit calendar year of the send. */
  year: number;
  /** 1 .. 0xFFFFFFFF */
  sequence: number;
}

/** fv invoice, nc credit note, nd debit note. */
export type DianDocumentPrefix = 'fv' | 'nc' | 'nd';

function stem({ nit, year, sequence }: DianFileSequence): string {
  if (!/^\d{1,10}$/.test(nit))
    throw new Error('DIAN file name: NIT must be 1 to 10 digits, without DV');
  if (!Number.isInteger(year) || year < 2000 || year > 9999)
    throw new Error('DIAN file name: invalid year');
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 0xffffffff) {
    throw new Error('DIAN file name: sequence must be between 1 and FFFFFFFF');
  }
  const counter = sequence.toString(16).toUpperCase().padStart(8, '0');
  return `${nit.padStart(10, '0')}${SOFTWARE_PROPIO}${String(year % 100).padStart(2, '0')}${counter}`;
}

export const xmlFileName = (
  prefix: DianDocumentPrefix,
  f: DianFileSequence,
): string => `${prefix}${stem(f)}.xml`;
export const zipFileName = (f: DianFileSequence): string => `z${stem(f)}.zip`;
