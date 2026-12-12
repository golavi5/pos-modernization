import { EmissionLine } from '../emission/emission.types';
import { roundHalfEven } from './ubl.format';

/** One line, with the amounts the XML and the UUID share (computed once, never re-derived). */
export interface LineCalc {
  id: number;
  source: EmissionLine;
  kind: 'standard' | 'bag';
  /** LineExtensionAmount: 0 for bag lines (they carry a nominal tax only, FAW01 pricing reference). */
  lineExtension: number;
  /** Price x quantity before the line discount (anexo FAV06). */
  base: number;
  discount: number;
  /** IVA of a standard line, or bag tax of a bag line. */
  tax: number;
}

export interface RateGroup {
  rate: number;
  taxable: number;
  tax: number;
}

export interface BagGroup {
  perUnit: number;
  tax: number;
}

export interface Totals {
  lines: LineCalc[];
  lineExtension: number;
  /** FAU04: sum of TaxableAmount of the first TaxTotal of each line (bag lines carry none). */
  taxExclusive: number;
  iva: number;
  ivaGroups: RateGroup[];
  bagTax: number;
  bagGroups: BagGroup[];
  /** FAU06: LineExtensionAmount + header TaxTotal amounts (IVA and bag tax). */
  taxInclusive: number;
  /** FAU14: TaxInclusive - allowances + charges; no header-level allowances or charges exist here. */
  payable: number;
}

/** Anexo 5.2.1.1: monetary tolerance of +-2.00 between related amounts. */
const TOLERANCE = 2;
/** Anexo 5.2.1.2: IVA amounts may differ +-5.00 from rate x base. */
const IVA_TOLERANCE = 5;

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const r2 = (n: number): number => roundHalfEven(n, 2);

function calcLine(l: EmissionLine, i: number): LineCalc {
  const fail = (why: string): never => {
    throw new Error(`UBL line ${i + 1} (${l.code}): ${why}`);
  };
  if (![l.quantity, l.unitPrice, l.subtotal, l.ivaAmount, l.total].every(Number.isFinite) || l.quantity <= 0) {
    fail('amounts must be finite and quantity positive');
  }
  if (l.description.length < 1 || l.description.length > 300) fail('description must be 1-300 characters (FAZ02)');
  if (l.bagTax) {
    return { id: i + 1, source: l, kind: 'bag', lineExtension: 0, base: 0, discount: 0, tax: r2(l.bagTax.total) };
  }
  const subtotal = r2(l.subtotal);
  const base = r2(l.grossSubtotal ?? l.subtotal);
  const discount = r2(base - subtotal);
  // FAV06: LineExtensionAmount = Price x BaseQuantity - discounts. Fails loudly when the sales
  // layer passed a tax-inclusive unit price instead of the net one.
  if (Math.abs(l.unitPrice * l.quantity - base) > TOLERANCE) {
    fail(`unitPrice x quantity (${l.unitPrice * l.quantity}) does not match the net base ${base}; unitPrice must exclude IVA`);
  }
  if (discount < 0) fail('subtotal exceeds grossSubtotal');
  if (Math.abs(l.ivaAmount - (subtotal * l.ivaRate) / 100) > IVA_TOLERANCE) {
    fail(`ivaAmount ${l.ivaAmount} is not ${l.ivaRate}% of ${subtotal} (+-5.00, anexo 5.2.1.2)`);
  }
  return { id: i + 1, source: l, kind: 'standard', lineExtension: subtotal, base, discount, tax: r2(l.ivaAmount) };
}

/** Totals of a document per anexo FAU02-FAU14 and FAS01-FAS07; fed to both the XML and the CUFE/CUDE. */
export function computeTotals(source: EmissionLine[]): Totals {
  if (source.length === 0) throw new Error('UBL document needs at least one line');
  const lines = source.map(calcLine);
  const standard = lines.filter((l) => l.kind === 'standard');
  const ivaGroups = [...new Set(standard.map((l) => l.source.ivaRate))]
    .sort((a, b) => a - b)
    .map((rate) => {
      const g = standard.filter((l) => l.source.ivaRate === rate);
      return { rate, taxable: sum(g.map((l) => l.lineExtension)), tax: sum(g.map((l) => l.tax)) };
    });
  const bags = lines.filter((l) => l.kind === 'bag');
  const bagGroups = [...new Set(bags.map((l) => l.source.bagTax!.perUnit))].sort((a, b) => a - b).map((perUnit) => ({
    perUnit,
    tax: sum(bags.filter((l) => l.source.bagTax!.perUnit === perUnit).map((l) => l.tax)),
  }));
  const lineExtension = sum(lines.map((l) => l.lineExtension));
  const iva = sum(ivaGroups.map((g) => g.tax));
  const bagTax = sum(bagGroups.map((g) => g.tax));
  const taxInclusive = lineExtension + iva + bagTax;
  if (Math.abs(sum(source.map((l) => l.total)) - taxInclusive) > TOLERANCE) {
    throw new Error(`UBL totals: sum of line totals differs from the derived payable ${taxInclusive} by more than 2.00`);
  }
  return {
    lines, lineExtension, taxExclusive: lineExtension, iva, ivaGroups, bagTax, bagGroups,
    taxInclusive, payable: taxInclusive,
  };
}
