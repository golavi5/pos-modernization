# FISC-004: invoice and credit note accepted by DIAN habilitación (2026-12-12)

Run by the owner on his laptop with `scripts/dian-testset-run.ts` (throwaway MySQL, real certificate with a
3-certificate chain, own NIT). Identifiers and names are deliberately not recorded here.

The code path: CertificateCustody, SigningService, T-04 UBL builder, XadesSigner, DianClient.

| Run | Call | Result |
|---|---|---|
| 1 | `--check` | built, signed, XSD-valid; nothing sent |
| 2 | `SendTestSetAsync` + `GetStatusZip` | upload received (ZipKey); "set de prueba ... no se encuentra registrado" (StatusCode 2): the test set was already completed for this NIT |
| 3 | `SendBillSync` | rejected (99): FAJ09, FAJ29, FAJ12, FAJ32 (municipality/department codes), FAB10b (prefix); FAJ43b notification (legal name). All were env-file values |
| 4 | `SendBillSync` | **accepted**: `StatusCode=00`, `IsValid=true`, "Procesado Correctamente.", "La Factura electrónica SETP994000001, ha sido autorizada." (exit 0) |
| 5 | `SendBillSync --credit-note` (NC3) | rejected (99): CAN01, `PaymentMeans` missing (our bug; the XSD does not require it); notifications CBF02, CBF04, CAJ71, CAK55 |
| 6 | `SendBillSync --credit-note` (NC4), after the fix | **accepted**: `StatusCode=00`, `IsValid=true`; notifications CAJ71, CAK55 (no email; consumidor final) |

## What this shows
DIAN accepted one invoice with one 19% IVA line to consumidor final, and a credit note cancelling it (concept 2):
the SOAP/WS-Security envelope, the ZIP and file names, the UBL, the CUFE/CUDE and the XAdES-EPES signature as built
(policy hash from DIAN's example, `SignerRole` `supplier`, full chain in `KeyInfo`). The documents went through the
backend's components from the owner script, not through an app endpoint.

## Not covered
Partial credit notes; debit notes; identified buyers; other taxes or exempt lines; `SendTestSetAsync` accepting a set; production;
contingency; numbering control (T-07); emission from the app (T-10). The portal's view of the invoice was not recorded.
