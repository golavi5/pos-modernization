import JSZip = require('jszip');
import { buildZip } from './dian.zip';

const DATE = new Date('2026-12-12T12:00:00Z');

describe('DIAN ZIP', () => {
  it('holds exactly the given files, byte for byte, and is deterministic', async () => {
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?><Invoice>Medellín</Invoice>';
    const entries = [{ fileName: 'fv1.xml', content: xml }];
    const bytes = await buildZip(entries, DATE);
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files)).toEqual(['fv1.xml']);
    expect(await zip.files['fv1.xml'].async('nodebuffer')).toEqual(
      Buffer.from(xml, 'utf8'),
    );
    expect((await buildZip(entries, DATE)).equals(bytes)).toBe(true);
  });

  it('refuses an empty set, more than 50 documents and duplicate names', async () => {
    const one = (i: number) => ({ fileName: `${i}.xml`, content: 'x' });
    await expect(buildZip([], DATE)).rejects.toThrow();
    await expect(
      buildZip(
        Array.from({ length: 51 }, (_, i) => one(i)),
        DATE,
      ),
    ).rejects.toThrow();
    await expect(buildZip([one(1), one(1)], DATE)).rejects.toThrow();
  });
});
