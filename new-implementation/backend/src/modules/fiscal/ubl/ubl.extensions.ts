import { AGENCY_ID, AGENCY_NAME, DIAN_DV, DIAN_NIT, ID_TYPE_NIT, NS } from './ubl.constants';
import { DianIssuerContext, SIGNATURE_SLOT } from './ubl.types';
import { el, txt, Xml } from './ubl.xml';

const agency = { schemeAgencyID: AGENCY_ID, schemeAgencyName: AGENCY_NAME };

/**
 * ext:UBLExtensions (anexo FAB01-FAB36 / FAC01-FAC03 / CAB). Two extensions are mandatory:
 * sts:DianExtensions first, then the extension that will hold the ds:Signature. The second is
 * written EMPTY (SIGNATURE_SLOT): T-05 replaces that exact string with the XAdES-EPES signature
 * block. This module signs nothing and reads no certificate. An empty ExtensionContent is not
 * valid against the XSD (it needs exactly one child), which is why the tests validate with the
 * slot filled by a DIAN example signature.
 */
export function dianExtensions(
  c: DianIssuerContext,
  o: { withInvoiceControl: boolean; securityCode: string; qrUrl: string },
): Xml {
  const n = c.numbering;
  const control = el(
    'sts:InvoiceControl',
    undefined,
    txt('sts:InvoiceAuthorization', n.resolution),
    el('sts:AuthorizationPeriod', undefined, txt('cbc:StartDate', n.startDate), txt('cbc:EndDate', n.endDate)),
    el('sts:AuthorizedInvoices', undefined, txt('sts:Prefix', n.prefix), txt('sts:From', String(n.from)), txt('sts:To', String(n.to))),
  );
  const content = el(
    'sts:DianExtensions',
    undefined,
    o.withInvoiceControl && control,
    el(
      'sts:InvoiceSource',
      undefined,
      txt('cbc:IdentificationCode', 'CO', {
        listAgencyID: '6',
        listAgencyName: 'United Nations Economic Commission for Europe',
        listSchemeURI: 'urn:oasis:names:specification:ubl:codelist:gc:CountryIdentificationCode-2.1',
      }),
    ),
    el(
      'sts:SoftwareProvider',
      undefined,
      txt('sts:ProviderID', c.software.providerNit, { ...agency, schemeID: c.software.providerDv, schemeName: ID_TYPE_NIT }),
      txt('sts:SoftwareID', c.software.id, agency),
    ),
    txt('sts:SoftwareSecurityCode', o.securityCode, agency),
    el(
      'sts:AuthorizationProvider',
      undefined,
      txt('sts:AuthorizationProviderID', DIAN_NIT, { ...agency, schemeID: DIAN_DV, schemeName: ID_TYPE_NIT }),
    ),
    txt('sts:QRCode', o.qrUrl),
  );
  return el('ext:UBLExtensions', undefined, el('ext:UBLExtension', undefined, el('ext:ExtensionContent', undefined, content)), SIGNATURE_SLOT);
}

/** Root attributes: the namespaces the signature (ds, xades, xades141) and DIAN extension (sts) need. */
export const rootAttrs = (main: string) => ({
  xmlns: main,
  'xmlns:cac': NS.cac,
  'xmlns:cbc': NS.cbc,
  'xmlns:ds': NS.ds,
  'xmlns:ext': NS.ext,
  'xmlns:sts': NS.sts,
  'xmlns:xades': NS.xades,
  'xmlns:xades141': NS.xades141,
  'xmlns:xsi': NS.xsi,
});
