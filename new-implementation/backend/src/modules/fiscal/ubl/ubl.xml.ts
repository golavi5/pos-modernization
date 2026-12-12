/**
 * Minimal XML writer. Every dynamic string goes through `esc`, so no document field can
 * add markup; template strings never receive raw values. Output is compact (no
 * insignificant whitespace) so the later C14N signature does not depend on indentation.
 */
export type Xml = string;
export type Attrs = Record<string, string | undefined>;

// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

/** Escapes text and attribute values; drops the characters XML 1.0 cannot carry at all. */
export function esc(value: string): string {
  return value
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const attrs = (a?: Attrs): string =>
  Object.entries(a ?? {})
    .filter((e): e is [string, string] => e[1] !== undefined)
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('');

/** Element with already-built (escaped) children; falsy children are skipped. */
export function el(name: string, a: Attrs | undefined, ...children: (Xml | false | undefined | null)[]): Xml {
  return `<${name}${attrs(a)}>${children.filter(Boolean).join('')}</${name}>`;
}

/** Element holding escaped text. */
export const txt = (name: string, value: string, a?: Attrs): Xml => `<${name}${attrs(a)}>${esc(value)}</${name}>`;
