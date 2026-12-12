import { readFileSync } from 'fs';
import { join } from 'path';
import { UblSchema, validateAgainstDianXsd, validateDianExtensions } from './xsd-validator.spec-util';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const EXAMPLES: [string, UblSchema][] = [
  ['Consumidor Final.xml', 'Invoice'],
  ['CreditNote.xml', 'CreditNote'],
  ['DebitNote.xml', 'DebitNote'],
];

describe('XSD harness (DIAN toolbox v1.9 XSDs, xmllint-wasm)', () => {
  it.each(EXAMPLES)("accepts DIAN's own example %s", async (file, kind) => {
    expect(await validateAgainstDianXsd(fixture(file), kind)).toEqual([]);
  });

  it.each(EXAMPLES)('rejects %s without cbc:ID (the harness really loads the schema)', async (file, kind) => {
    const errors = await validateAgainstDianXsd(fixture(file).replace(/<cbc:ID>[^<]*<\/cbc:ID>/, ''), kind);
    expect(errors.join('\n')).toMatch(/UUID': This element is not expected. Expected is \( .*ID \)/);
  });

  it('knows the extension content is lax: a stray element inside sts:DianExtensions passes the main XSD', async () => {
    const bad = fixture('CreditNote.xml').replace('<sts:SoftwareProvider>', '<sts:Bogus/><sts:SoftwareProvider>');
    expect(await validateAgainstDianXsd(bad, 'CreditNote')).toEqual([]);
  });

  it('validates the sts:DianExtensions block of Consumidor Final.xml on its own, and catches a stray element', async () => {
    const xml = fixture('Consumidor Final.xml');
    expect(await validateDianExtensions(xml)).toEqual([]);
    const bad = xml.replace('<sts:SoftwareProvider>', '<sts:Bogus/><sts:SoftwareProvider>');
    expect((await validateDianExtensions(bad)).join('\n')).toMatch(/Bogus/);
  });
});
