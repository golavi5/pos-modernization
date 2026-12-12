# FISC-004: first document accepted by DIAN habilitación (2026-12-12)

Run by the owner on his laptop with `scripts/dian-testset-run.ts` (throwaway MySQL, real certificate with a
3-certificate chain, own NIT). Identifiers and names are deliberately not recorded here.

The code path: CertificateCustody, SigningService, T-04 UBL builder, XadesSigner, DianClient.

| Run | Call | Result |
|---|---|---|
| 1 | `--check` | built, signed, XSD-valid; nothing sent |
| 2 | `SendTestSetAsync` + `GetStatusZip` | upload received (ZipKey); "set de prueba ... no se encuentra registrado" (StatusCode 2): the test set was already completed for this NIT |
| 3 | `SendBillSync` | rejected (99): FAJ09, FAJ29, FAJ12, FAJ32 (municipality/department codes), FAB10b (prefix); FAJ43b notification (legal name). All were env-file values |
| 4 | `SendBillSync` | **accepted**: `StatusCode=00`, `IsValid=true`, "Procesado Correctamente.", "La Factura electrónica SETP994000001, ha sido autorizada." (exit 0) |

## What this shows
DIAN accepted, for one invoice with one 19% IVA line to consumidor final: the SOAP/WS-Security envelope, the ZIP and
file names, the UBL, the CUFE and the XAdES-EPES signature as built (policy hash from DIAN's example, `SignerRole`
`supplier`, full chain in `KeyInfo`).

## Not covered
Nota crédito; identified buyers; other taxes or exempt lines; `SendTestSetAsync` accepting a set; production;
contingency; numbering control (T-07); emission from the app (T-10). The portal's view of the invoice was not recorded.
