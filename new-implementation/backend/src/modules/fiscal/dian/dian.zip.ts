import JSZip = require('jszip');

export interface DianZipEntry {
  fileName: string;
  content: string | Buffer;
}

/** Anexo 6.5.8 / 7.8.1: one document for the synchronous service, fewer than 51 otherwise. */
export const MAX_ZIP_DOCUMENTS = 50;

/** ZIP with the signed XML files at its root. `date` fixes the entry timestamps (same input, same bytes). */
export async function buildZip(
  entries: DianZipEntry[],
  date: Date,
): Promise<Buffer> {
  if (entries.length < 1 || entries.length > MAX_ZIP_DOCUMENTS) {
    throw new Error(`a DIAN ZIP holds 1 to ${MAX_ZIP_DOCUMENTS} documents`);
  }
  if (new Set(entries.map((e) => e.fileName)).size !== entries.length)
    throw new Error('duplicate file name in ZIP');
  const zip = new JSZip();
  for (const e of entries) zip.file(e.fileName, e.content, { date });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
