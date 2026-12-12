/** DIAN literals used by the builders. Each cites the anexo tecnico v1.9 (Res. 000165/2023) or a code list. */

export const NS = {
  invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  creditNote: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  ext: 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
  ds: 'http://www.w3.org/2000/09/xmldsig#',
  sts: 'dian:gov:co:facturaelectronica:Structures-2-1',
  xades: 'http://uri.etsi.org/01903/v1.3.2#',
  xades141: 'http://uri.etsi.org/01903/v1.4.1#',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance',
} as const;

/** FAD01 / CAD01 */
export const UBL_VERSION = 'UBL 2.1';
/** FAD03 / CAD03 literals */
export const PROFILE_INVOICE = 'DIAN 2.1: Factura Electrónica de Venta';
export const PROFILE_CREDIT_NOTE = 'DIAN 2.1: Nota Crédito de Factura Electrónica de Venta';
/** 13.2.5.1 operation type "Estandar" (invoice); 13.2.5.3 type 20 = credit note that references an invoice. */
export const CUSTOMIZATION_INVOICE = '10';
export const CUSTOMIZATION_CREDIT_NOTE = '20';
/** 13.1.3 document type codes. */
export const TYPE_INVOICE = '01';
export const TYPE_CREDIT_NOTE = '91';
/** 13.2.2 / 13.2.3: UUID@schemeName values. */
export const SCHEME_CUFE = 'CUFE-SHA384';
export const SCHEME_CUDE = 'CUDE-SHA384';
/** FAD15: the only currency DIAN accepts for these documents. */
export const CURRENCY = 'COP';
/** 13.3.6: unit of quantity "Unidad". */
export const UNIT_CODE = '94';

/** DIAN's agency literals (FAB20/FAB21/FAB31-FAB35). */
export const AGENCY_ID = '195';
export const AGENCY_NAME = 'CO, DIAN (Dirección de Impuestos y Aduanas Nacionales)';
/** FAB31: NIT of the DIAN (DV 4, FAB34), document type 31 (FAB35). */
export const DIAN_NIT = '800197268';
export const DIAN_DV = '4';
/** 13.2.1: tipo de documento 31 = NIT; 13 = cedula de ciudadania (consumidor final, FAK25). */
export const ID_TYPE_NIT = '31';
export const ID_TYPE_CC = '13';

/** FAK03 / FAK62 notes: the consumidor final document is twelve 2s and AdditionalAccountID 2. */
export const FINAL_CONSUMER = {
  id: '222222222222',
  name: 'consumidor final',
  organizationType: 2,
  /** FAK26 note. */
  responsibility: 'R-99-PN',
  /** 13.2.6.2 "ZZ No aplica": for a buyer without tax details, consumidor final included. */
  taxScheme: { id: 'ZZ', name: 'No aplica' },
} as const;

/** 13.2.2 Tributos. */
export const TAX_IVA = { id: '01', name: 'IVA' } as const;
export const TAX_BAG = { id: '22', name: 'INC Bolsas' } as const;

/** 13.3.10 / CodigoPrecioReferencia: "03 Otro valor" (the DIAN examples write 03). */
export const PRICE_TYPE_OTHER = '03';
/** 13.3.8: "00 Descuento no condicionado". */
export const DISCOUNT_UNCONDITIONAL = '00';
/** 13.3.5: "999 Estandar de adopcion del contribuyente" (schemeName not validated). */
export const ITEM_SCHEME_TAXPAYER = '999';
/** 13.2.4 concept codes of a nota credito (1..6 in the table). */
export const CREDIT_NOTE_CONCEPTS = [1, 2, 3, 4, 5, 6] as const;

/** 11.7.1 QR URLs per environment. */
export const QR_URL = {
  1: 'https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=',
  2: 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey=',
} as const;
