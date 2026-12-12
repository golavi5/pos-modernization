# M5 — Emisión directa ante la DIAN (software propio por emisor)

**Status**: APPROVED — 2026-12-12 (PR #125, #126, #127, #128, #130). T-02 (custodia del certificado), T-03 (`SigningService` con puerta de autorización y `fiscal_signing_log` de solo inserción por triggers) y T-04 (constructor UBL 2.1 sin firmar de factura 01 y nota crédito 91, con CUFE/CUDE) construidas y probadas. T-05 (firma XAdES-EPES en Node, `XadesSigner`; añade `SigningService.signPrepared`, aceptado por el propietario) construida: valida contra los XSD, la canonicalización coincide con libxml2 y tres ejemplos firmados por la DIAN verifican con nuestro código; la firma XMLDSig de factura y nota crédito de prueba verificó con el JDK (2026-12-12, [registro](../verification/t05-xmldsig/README.md)). T-04 valida contra los XSD de la DIAN (caja de herramientas V1.9 v2026-2, incluidos en el repo con su procedencia) y reproduce los ejemplos resueltos del anexo (CUFE 11.2.1, CUDE 11.4.3); los documentos autorizados arriba son las únicas pruebas con el servicio de la DIAN. Solo el rol `superadmin` guarda un certificado, así que por ahora únicamente el del propietario; guardar la clave de un cliente sigue **bloqueado** hasta que la ECD (SOENAC) confirme que un tercero puede custodiarla y usarla. T-01 cancelada (decisión del propietario, 2026-12-11: el documento equivalente POS sale del alcance; solo factura electrónica). Abiertos: `authorizationId` sin validar contra un registro (T-10); los triggers no frenan `TRUNCATE`/`DROP`; T-04 deja 9 puntos VERIFY en el código (impuesto de bolsas, `discrepancyCode`, un solo `PaymentMeans`, INC/ICA en 0, sin nota crédito sin referencia, `reference.issueDate`) y exige precios sin IVA (T-10 debe convertir los precios con IVA incluido). VERIFY de T-05: hash de la política tomado del ejemplo de la DIAN, `SignerRole` `supplier`, cadena completa en `KeyInfo`. T-06 (cliente SOAP `SendTestSetAsync`/`SendBillSync`/`GetStatusZip`, ZIP y nombres, y `scripts/dian-testset-run.ts` que corre el propietario) construida contra un servidor local simulado; **el 2026-12-12 la DIAN autorizó en habilitación una factura de venta** (`SendBillSync`, `StatusCode 00`, ejecutada por el propietario; [registro](../verification/2026-12-12-fisc-004-habilitacion.md)). URL de habilitación confirmada contra el WSDL; la de producción no. **La nota crédito que la anula también fue autorizada** (2026-12-12), con lo que el primer criterio de aceptación se cumple desde los componentes del backend (script del propietario, aún no desde la app). Falta: adquirente identificado, otros impuestos, emisor cero en producción. T-07..T-10 abiertos. Sin verificar en staging. Desglosado de SPEC-FISC-001 (Fase 4). Depende de SPEC-FISC-003.

Origen: [diseño](../superpowers/specs/2026-06-10-fiscal-platform-design.md) §4.1, ADR-007, [spike](../superpowers/specs/2026-11-09-fisc-001-signing-spike-plan.md#result), [certificado único](../superpowers/specs/2026-11-18-fisc-001-shared-certificate-research.md).

## 1. Objetivo
`DianDirectAdapter` detrás del mismo `EmissionPort`, con cambio por emisor, para dejar de pagar por documento.

## 2. Lo que se sabe y lo que no
- **Probado (spike 2026-11-18):** una factura de venta aceptada en habilitación; UBL, CUFE, XAdES-EPES y SOAP/WS-Security según el anexo v1.9.
- **No probado:** notas crédito/débito. **Fuera de alcance por decisión del propietario (2026-12-11):** el documento equivalente POS; solo factura electrónica de venta. El ahorro por documento se evalúa con ese supuesto.
- **Un certificado para todos los clientes no es viable** (regla ZE03): un certificado por emisor.

## 3. Tareas
- **T-01** ~~Segundo spike: documento equivalente POS~~ **Cancelado 2026-12-11** (el POS sale del alcance).
- **T-02** Custodia (ADR-007): almacén con cifrado de sobre, clave maestra fuera de la base, descifrado solo dentro de `SigningService`. **Condición previa a guardar la clave de un cliente:** confirmación de la ECD (SOENAC) de que un tercero puede custodiar y usar el certificado. Mientras tanto, solo el certificado del propietario.
- **T-03** `SigningService`: no firma sin autorización; bitácora `fiscal_signing_log` solo de inserción.
- **T-04** Constructor UBL 2.1 y CUFE/CUDE para factura y notas, validado con los XSD de la DIAN en las pruebas.
- **T-05** Firma XAdES-EPES en Node (el spike usó Python; evaluar librería o implementación propia sobre canonicalización).
- **T-06** Cliente SOAP: `SendBillSync`/`SendTestSetAsync`/`GetStatusZip`, nombres de archivo según el anexo.
- **T-07** Numeración: consecutivo tomado al emitir, bajo bloqueo del rango. **VERIFY** reglas de la resolución de numeración.
- **T-08** Contingencia (factura tipo 03 del anexo). **VERIFY** disparadores y plazos.
- **T-09** Alta guiada de habilitación por emisor y alertas de vencimiento del certificado (60/30/7 días).
- **T-10** Cambio por emisor Plemsi ↔ directo, y primer emisor en producción (emisor cero).

## 4. Aceptación
- Factura y nota crédito aceptadas en habilitación desde el backend, con registro en `docs/verification/`.
- Un volcado de la base no permite firmar (prueba de la custodia).
- Emisor cero emite en producción por la vía directa.

## 5. Fuera de alcance
Ser Proveedor Tecnológico; HSM/KMS (queda como reemplazo posterior de la custodia).
