import { AGENCY_ID, AGENCY_NAME, FINAL_CONSUMER, ID_TYPE_CC, ID_TYPE_NIT } from './ubl.constants';
import { DianAddress, DianIssuerContext, UblBuyer } from './ubl.types';
import { el, txt, Xml } from './ubl.xml';

const country = (): Xml => el('cac:Country', undefined, txt('cbc:IdentificationCode', 'CO'), txt('cbc:Name', 'Colombia', { languageID: 'es' }));

/** Anexo FAJ08-FAJ15 / FAK08-FAK15: the same address block under PhysicalLocation and RegistrationAddress. */
function addressBody(a: DianAddress): Xml[] {
  return [
    txt('cbc:ID', a.municipalityCode),
    txt('cbc:CityName', a.cityName),
    a.postalZone ? txt('cbc:PostalZone', a.postalZone) : '',
    txt('cbc:CountrySubentity', a.departmentName),
    txt('cbc:CountrySubentityCode', a.departmentCode),
    el('cac:AddressLine', undefined, txt('cbc:Line', a.line)),
    country(),
  ];
}
const registrationAddress = (a: DianAddress): Xml => el('cac:RegistrationAddress', undefined, ...addressBody(a));
const physicalLocation = (a: DianAddress): Xml => el('cac:PhysicalLocation', undefined, el('cac:Address', undefined, ...addressBody(a)));

const companyId = (id: string, type: string, dv?: string): Xml =>
  txt('cbc:CompanyID', id, { schemeAgencyID: AGENCY_ID, schemeAgencyName: AGENCY_NAME, schemeID: dv, schemeName: type });

/** FAJ03-FAJ49: issuer. The CorporateRegistrationScheme ID carries the numbering prefix (FAB10 notification). */
export function supplierParty(c: DianIssuerContext, prefix: string): Xml {
  return el(
    'cac:AccountingSupplierParty',
    undefined,
    txt('cbc:AdditionalAccountID', String(c.organizationType), { schemeAgencyID: AGENCY_ID }),
    el(
      'cac:Party',
      undefined,
      el('cac:PartyName', undefined, txt('cbc:Name', c.tradeName)),
      physicalLocation(c.address),
      el(
        'cac:PartyTaxScheme',
        undefined,
        txt('cbc:RegistrationName', c.legalName),
        companyId(c.nit, ID_TYPE_NIT, c.dv),
        txt('cbc:TaxLevelCode', c.responsibilities.join(';')),
        registrationAddress(c.address),
        el('cac:TaxScheme', undefined, txt('cbc:ID', c.taxScheme.id), txt('cbc:Name', c.taxScheme.name)),
      ),
      el(
        'cac:PartyLegalEntity',
        undefined,
        txt('cbc:RegistrationName', c.legalName),
        companyId(c.nit, ID_TYPE_NIT, c.dv),
        prefix ? el('cac:CorporateRegistrationScheme', undefined, txt('cbc:ID', prefix)) : '',
      ),
    ),
  );
}

/** What the CUFE/CUDE needs from the buyer (NumAdq, anexo 11.2) and what the XML shows. */
export interface BuyerView {
  /** NumAdq: identification without DV. */
  id: string;
  xml: Xml;
}

/** FAK01-FAK60. `null` = consumidor final (FAK61/FAK62 mandatory, FAK25 type 13, FAK26 R-99-PN, ZZ "No aplica"). */
export function customerParty(b: UblBuyer | null): BuyerView {
  const fc = FINAL_CONSUMER;
  const party = b
    ? {
        orgType: b.organizationType,
        name: b.name,
        id: b.identification,
        type: b.documentType,
        dv: b.documentType === ID_TYPE_NIT ? b.dv : undefined,
        level: b.responsibilities.join(';'),
        scheme: b.taxScheme,
        address: b.address,
      }
    : { orgType: fc.organizationType, name: fc.name, id: fc.id, type: ID_TYPE_CC, dv: undefined, level: fc.responsibility, scheme: fc.taxScheme, address: undefined };
  if (party.type === ID_TYPE_NIT && !party.dv) throw new Error('UBL buyer: a NIT buyer needs its DV (FAK24)');
  const xml = el(
    'cac:AccountingCustomerParty',
    undefined,
    txt('cbc:AdditionalAccountID', String(party.orgType)),
    el(
      'cac:Party',
      undefined,
      b ? '' : el('cac:PartyIdentification', undefined, txt('cbc:ID', party.id, { schemeName: party.type })),
      el('cac:PartyName', undefined, txt('cbc:Name', party.name)),
      party.address ? physicalLocation(party.address) : '',
      el(
        'cac:PartyTaxScheme',
        undefined,
        txt('cbc:RegistrationName', party.name),
        companyId(party.id, party.type, party.dv),
        txt('cbc:TaxLevelCode', party.level),
        party.address ? registrationAddress(party.address) : '',
        el('cac:TaxScheme', undefined, txt('cbc:ID', party.scheme.id), txt('cbc:Name', party.scheme.name)),
      ),
      el('cac:PartyLegalEntity', undefined, txt('cbc:RegistrationName', party.name), companyId(party.id, party.type, party.dv)),
    ),
  );
  return { id: party.id, xml };
}
