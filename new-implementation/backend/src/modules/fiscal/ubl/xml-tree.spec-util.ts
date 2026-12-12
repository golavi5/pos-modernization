/**
 * Tiny XML reader for tests (no dependency): well-formed documents without CDATA or comments,
 * which is all DIAN's examples and our builders produce. `q(node, 'a/b[2]/c')` walks by local
 * prefixed names; `[n]` is 1-based.
 */
export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: XNode[];
  text: string;
}

const decode = (s: string): string =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function parseXml(xml: string): XNode {
  const root: XNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<\?[\s\S]*?\?>|<\/([^>\s]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const top = stack[stack.length - 1];
    if (m[1]) stack.pop();
    else if (m[2]) {
      const attrs: Record<string, string> = {};
      for (const a of m[3].matchAll(/([^\s=]+)="([^"]*)"/g)) attrs[a[1]] = decode(a[2]);
      const n: XNode = { name: m[2], attrs, children: [], text: '' };
      top.children.push(n);
      if (!m[4]) stack.push(n);
    } else if (m[5] !== undefined) top.text += decode(m[5]);
  }
  return root.children[0];
}

export function qAll(node: XNode, path: string): XNode[] {
  return path.split('/').reduce<XNode[]>((cur, seg) => {
    const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(seg)!;
    const hits = cur.flatMap((c) => c.children.filter((k) => k.name === m[1]));
    return m[2] ? hits.slice(Number(m[2]) - 1, Number(m[2])) : hits;
  }, [node]);
}

export const q = (node: XNode, path: string): XNode | undefined => qAll(node, path)[0];
export const text = (node: XNode, path: string): string | undefined => q(node, path)?.text.trim();
