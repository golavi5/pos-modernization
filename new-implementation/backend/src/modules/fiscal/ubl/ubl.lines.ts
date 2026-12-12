import {
  CURRENCY, DISCOUNT_UNCONDITIONAL, ITEM_SCHEME_TAXPAYER, PRICE_TYPE_OTHER, TAX_BAG, TAX_IVA, UNIT_CODE,
} from './ubl.constants';
import { money, percent, quantity } from './ubl.format';
import { LineCalc, Totals } from './ubl.totals';
import { el, txt, Xml } from './ubl.xml';

const cur = { currencyID: CURRENCY };
const amount = (name: string, n: number): Xml => txt(name, money(n), cur);

/** FAS13-FAS17 / FAX13-FAX17 */
const category = (tax: { id: string; name: string }, pct?: number): Xml =>
  el('cac:TaxCategory', undefined, pct === undefined ? '' : txt('cbc:Percent', percent(pct)), el('cac:TaxScheme', undefined, txt('cbc:ID', tax.id), txt('cbc:Name', tax.name)));

/** FAS04-FAS07: one TaxSubtotal per rate. Exempt (0%) is reported as IVA 0.00 with its base, as DIAN's "Exento de IVA" example. */
const ivaSubtotal = (taxable: number, tax: number, rate: number): Xml =>
  el('cac:TaxSubtotal', undefined, amount('cbc:TaxableAmount', taxable), amount('cbc:TaxAmount', tax), category(TAX_IVA, rate));

/**
 * Nominal bag tax (anexo FAS09-FAS11 BaseUnitMeasure/PerUnitAmount, tax 22 of 13.2.2).
 * VERIFY: DIAN's example omits TaxableAmount for this tax while FAS05 says it carries the
 * number of taxed units; the example is followed because adding units would break FAU04.
 */
const bagSubtotal = (tax: number, perUnit: number): Xml =>
  el(
    'cac:TaxSubtotal',
    undefined,
    amount('cbc:TaxAmount', tax),
    txt('cbc:BaseUnitMeasure', '1', { unitCode: UNIT_CODE }),
    amount('cbc:PerUnitAmount', perUnit),
    category(TAX_BAG),
  );

/** Header TaxTotal blocks (FAS01): one per tax scheme, IVA first, then bag tax. */
export function headerTaxTotals(t: Totals): Xml[] {
  const iva = t.ivaGroups.length
    ? [el('cac:TaxTotal', undefined, amount('cbc:TaxAmount', t.iva), ...t.ivaGroups.map((g) => ivaSubtotal(g.taxable, g.tax, g.rate)))]
    : [];
  const bag = t.bagGroups.length
    ? [el('cac:TaxTotal', undefined, amount('cbc:TaxAmount', t.bagTax), ...t.bagGroups.map((g) => bagSubtotal(g.tax, g.perUnit)))]
    : [];
  return [...iva, ...bag];
}

/** FAU01-FAU14 / CAU: no header allowances, charges or prepayments, so Payable = TaxInclusive. */
export const monetaryTotal = (t: Totals): Xml =>
  el(
    'cac:LegalMonetaryTotal',
    undefined,
    amount('cbc:LineExtensionAmount', t.lineExtension),
    amount('cbc:TaxExclusiveAmount', t.taxExclusive),
    amount('cbc:TaxInclusiveAmount', t.taxInclusive),
    amount('cbc:PayableAmount', t.payable),
  );

/** FBE: line discount (13.3.8 code 00). Price x quantity is the gross base; LineExtensionAmount is net (FAV06). */
const discount = (l: LineCalc): Xml =>
  el(
    'cac:AllowanceCharge',
    undefined,
    txt('cbc:ID', '1'),
    txt('cbc:ChargeIndicator', 'false'),
    txt('cbc:AllowanceChargeReasonCode', DISCOUNT_UNCONDITIONAL),
    txt('cbc:AllowanceChargeReason', 'Descuento'),
    txt('cbc:MultiplierFactorNumeric', percent(l.base === 0 ? 0 : (l.discount / l.base) * 100)),
    amount('cbc:Amount', l.discount),
    amount('cbc:BaseAmount', l.base),
  );

/**
 * One InvoiceLine / CreditNoteLine. A bag line has LineExtensionAmount 0 and its reference
 * price in PricingReference (FAV06 note, FAW01-FAW05), carrying only the nominal tax.
 */
export function line(tag: 'cac:InvoiceLine' | 'cac:CreditNoteLine', l: LineCalc): Xml {
  const s = l.source;
  const qtyTag = tag === 'cac:InvoiceLine' ? 'cbc:InvoicedQuantity' : 'cbc:CreditedQuantity';
  const q = quantity(s.quantity);
  const bag = l.kind === 'bag';
  const taxTotal = el(
    'cac:TaxTotal',
    undefined,
    amount('cbc:TaxAmount', l.tax),
    bag ? bagSubtotal(l.tax, s.bagTax!.perUnit) : ivaSubtotal(l.lineExtension, l.tax, s.ivaRate),
  );
  return el(
    tag,
    undefined,
    txt('cbc:ID', String(l.id)),
    txt(qtyTag, q, { unitCode: UNIT_CODE }),
    amount('cbc:LineExtensionAmount', l.lineExtension),
    bag &&
      el(
        'cac:PricingReference',
        undefined,
        el('cac:AlternativeConditionPrice', undefined, amount('cbc:PriceAmount', s.bagTax!.perUnit), txt('cbc:PriceTypeCode', PRICE_TYPE_OTHER)),
      ),
    l.discount > 0 && discount(l),
    taxTotal,
    el(
      'cac:Item',
      undefined,
      txt('cbc:Description', s.description),
      el('cac:SellersItemIdentification', undefined, txt('cbc:ID', s.code)),
      el('cac:StandardItemIdentification', undefined, txt('cbc:ID', s.code, { schemeID: ITEM_SCHEME_TAXPAYER })),
    ),
    el('cac:Price', undefined, amount('cbc:PriceAmount', bag ? 0 : s.unitPrice), txt('cbc:BaseQuantity', q, { unitCode: UNIT_CODE })),
  );
}
