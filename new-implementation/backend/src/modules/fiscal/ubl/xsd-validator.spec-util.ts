import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { validateXML } from 'xmllint-wasm';
import { NS } from './ubl.constants';
import { SIGNATURE_SLOT } from './ubl.types';

/**
 * Test-only helper: validates XML against DIAN's vendored UBL 2.1 XSDs (xsd/maindoc +
 * xsd/common, see PROVENANCE.md) with the WASM libxml2 of `xmllint-wasm`. Excluded from
 * `nest build` (tsconfig.build.json). No network; the schemas are read from this folder.
 */
const XSD_DIR = join(__dirname, 'xsd');

const read = (rel: string) => ({ fileName: rel, contents: readFileSync(join(XSD_DIR, rel), 'utf8') });
const filesIn = (dir: string) => readdirSync(join(XSD_DIR, dir)).filter((f) => f.endsWith('.xsd')).map((f) => `${dir}/${f}`);

export type UblSchema = 'Invoice' | 'CreditNote' | 'DebitNote';

/** Validates against one main XSD, passed by relative path so `../common/...` imports resolve against the preloaded files. */
async function validate(xml: string, main: string): Promise<string[]> {
  const preload = [...filesIn('common'), ...filesIn('maindoc').filter((f) => f !== main)].map(read);
  const res = await validateXML({
    xml: [{ fileName: 'document.xml', contents: xml }],
    schema: [read(main)],
    preload,
    initialMemoryPages: 512,
    maxMemoryPages: 2048,
  });
  return res.valid ? [] : res.errors.map((e) => e.message);
}

/** Full-document validation as DIAN ships the XSD (ExtensionContent is lax: the DIAN extension is NOT checked here). */
export const validateAgainstDianXsd = (xml: string, kind: UblSchema): Promise<string[]> =>
  validate(xml, `maindoc/UBL-${kind}-2.1.xsd`);

/**
 * The extension content is `xsd:any` (lax) in the UBL XSD, so a typo inside sts:DianExtensions would
 * pass the check above. This validates that block on its own against DIAN_UBL_Structures.xsd.
 */
export function validateDianExtensions(xml: string): Promise<string[]> {
  const m = /<sts:DianExtensions>[\s\S]*<\/sts:DianExtensions>/.exec(xml);
  if (!m) return Promise.resolve(['no sts:DianExtensions block']);
  const standalone = m[0].replace('<sts:DianExtensions>', `<sts:DianExtensions xmlns:sts="${NS.sts}" xmlns:cbc="${NS.cbc}" xmlns:cac="${NS.cac}">`);
  return validate(standalone, 'maindoc/DIAN_UBL_Structures.xsd').then((errs) => errs.filter((e) => !KNOWN_XSD_DEFECT.test(e)));
}

/**
 * DIAN_UBL_Structures.xsd types ProviderID/AuthorizationProviderID@schemeID as a document-type
 * enumeration, but anexo FAB22/FAB34 (and DIAN's own examples) put the NIT's DV there. The anexo
 * prevails, so that one facet error is ignored; everything else in the block is still checked.
 */
const KNOWN_XSD_DEFECT = /attribute 'schemeID': \[facet 'enumeration'\]/;

/** A complete ds:Signature taken from DIAN's own CreditNote example, used only to fill the empty slot for XSD validation. */
export const dianExampleSignature = (): string => {
  const s = readFileSync(join(__dirname, 'fixtures', 'CreditNote.xml'), 'utf8');
  return /<ds:Signature[\s\S]*<\/ds:Signature>/.exec(s)![0];
};

/**
 * Validates a SIGNED document (XadesSigner output) as it is: the real ds:Signature sits in the slot.
 */
export async function validateSigned(xml: string, kind: Exclude<UblSchema, 'DebitNote'>): Promise<string[]> {
  return [...(await validateAgainstDianXsd(xml, kind)), ...(await validateDianExtensions(xml))];
}

/**
 * Validates an UNSIGNED builder output: the (invalid-by-design) empty signature slot is filled with
 * DIAN's example signature first, then the whole document and the DIAN extension block are checked.
 */
export async function validateUnsigned(xml: string, kind: Exclude<UblSchema, 'DebitNote'>): Promise<string[]> {
  if (xml.split(SIGNATURE_SLOT).length !== 2) return ['the signature slot must appear exactly once'];
  const filled = xml.replace(SIGNATURE_SLOT, `<ext:UBLExtension><ext:ExtensionContent>${dianExampleSignature()}</ext:ExtensionContent></ext:UBLExtension>`);
  return [...(await validateAgainstDianXsd(filled, kind)), ...(await validateDianExtensions(xml))];
}
