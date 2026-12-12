import { CreditNoteDocument, EmissionLine, InvoiceDocument } from '../emission/emission.types';
import { DianIssuerContext, UblBuyer, UblDocumentExtras } from './ubl.types';

/**
 * Test data. The issuer mirrors DIAN's own example `Consumidor Final.xml` (habilitacion set:
 * resolution 18760000001, SETP 990000000-995000000, its technical key); the PIN is made up.
 */
export const CTX: DianIssuerContext = {
  environment: 2,
  nit: '99998888',
  dv: '6',
  legalName: 'A & M INTERNACIONAL DE COMERCIO SAS',
  tradeName: 'A & M INTERNACIONAL DE COMERCIO SAS',
  organizationType: 1,
  responsibilities: ['O-48'],
  taxScheme: { id: '01', name: 'IVA' },
  address: { municipalityCode: '05001', cityName: 'Medellín', departmentName: 'Antioquia', departmentCode: '05', line: 'CR 9 A N0 99 - 07 OF 802', postalZone: '050031' },
  software: { providerNit: '99998888', providerDv: '6', id: '20980788-349c-427a-aefd-a5674e7faf63', pin: '12345' },
  technicalKey: 'fc8eac422eba16e22ffd8c6f94b3f40a6e38162c',
  numbering: { resolution: '18760000001', startDate: '2019-01-19', endDate: '2030-01-19', prefix: 'SETP', from: 990000000, to: 995000000 },
};

export const BUYER: UblBuyer = {
  organizationType: 1,
  documentType: '31',
  identification: '900108281',
  dv: '3',
  name: 'ADQUIRIENTE DE EJEMPLO',
  responsibilities: ['O-99'],
  taxScheme: { id: '01', name: 'IVA' },
  address: { municipalityCode: '11001', cityName: 'Bogotá, D.C.', departmentName: 'Bogotá', departmentCode: '11', line: 'CARRERA 8 No 20-14/40' },
};

/** 2026-12-12 15:30:10 in Bogota (UTC-5). */
export const NOW = new Date('2026-12-12T20:30:10Z');

export const CASH = { form: 1 as const, meansCode: '10' };
export const extras = (buyer: UblBuyer | null = BUYER): UblDocumentExtras => ({ buyer, payment: CASH });

/** Net unit price 10000 x3 at 19% IVA: the sales layer already split base and tax. */
export const LINE_19: EmissionLine = {
  code: 'AOHV84-225', description: 'Base para TV', quantity: 3, unitPrice: 10000, ivaRate: 19, subtotal: 30000, ivaAmount: 5700, total: 35700,
};
export const LINE_EXEMPT: EmissionLine = {
  code: 'ACE-5L', description: 'Galón de aceite 5 lts', quantity: 1, unitPrice: 50000, ivaRate: 0, subtotal: 50000, ivaAmount: 0, total: 50000,
};
/** 300000 gross, 50000 discount, 250000 net (DIAN example line 1). */
export const LINE_DISCOUNT: EmissionLine = {
  code: 'AOHV84-225', description: 'Base para TV', quantity: 1, unitPrice: 300000, ivaRate: 19, subtotal: 250000, grossSubtotal: 300000, ivaAmount: 47500, total: 297500,
};
export const LINE_BAG: EmissionLine = {
  code: 'BOLSA', description: 'Bolsas', quantity: 2, unitPrice: 0, ivaRate: 0, subtotal: 0, ivaAmount: 0, total: 60, bagTax: { perUnit: 30, total: 60 },
};

export const invoice = (lines: EmissionLine[], over: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  type: 'invoice', prefix: 'SETP', number: 990058987, resolution: '18760000001', lines, buyer: null, sendEmail: false, ...over,
});

export const CUFE_OF_ORIGINAL = 'e988c01fe2901d1bbf37911758961f7083b6e5c58400552b309549d6fbaa6402c8ff67b51d3c6f4ed478dc94b0c8b0fc';
export const creditNote = (lines: EmissionLine[], over: Partial<CreditNoteDocument> = {}): CreditNoteDocument => ({
  type: 'credit_note', prefix: 'NC', number: 3, resolution: '', lines, buyer: null, sendEmail: false,
  reference: { number: 'SETP990000015', cufe: CUFE_OF_ORIGINAL, issueDate: '2026-12-01' },
  discrepancyCode: 1, discrepancyDescription: 'Devolución parcial de los bienes vendidos', ...over,
});
