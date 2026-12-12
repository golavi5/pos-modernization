# Provenance of the vendored DIAN files

Everything under `xsd/` and `fixtures/` is DIAN material copied **byte-identical** from the
official toolbox. `.gitattributes` in this folder (`-text`) stops git from normalising line
endings (the example XMLs use CRLF). Do not edit, reformat or re-save these files.

| | |
|---|---|
| Toolbox | "Caja de herramientas FE - V1.9 - (v2026-2)" |
| Official URL | https://www.dian.gov.co/impuestos/factura-electronica/Documents/Caja-de-herramientas-FE_V19_v2026.zip |
| Anexo tecnico | https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf (Resolucion 000165 de 2023-11-01) |
| Downloaded | 2026-12-12 |
| SHA-256 of the zip | `868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5` |
| SHA-256 of the anexo PDF | `1b4022ac112232cd525a455432b2bdfc977d2edcf14c1c7aa26f8ba93fe47ded` |

**The anexo tecnico prevails over the example XMLs and over the XSDs on any difference.**
The examples are kitchen-sink documents with values that contradict each other (for example the
`cbc:Note` of `CreditNote.xml` hashes a NIT that is not the document's supplier). The builders in
`../` follow the anexo and cite its section; where they differ from an example the tests say so.

## What is vendored and why

| Path | Source in the toolbox | Used for |
|---|---|---|
| `xsd/common/*.xsd` (14 files) | `XSD/common/` | imports of the main schemas |
| `xsd/maindoc/UBL-Invoice-2.1.xsd`, `UBL-CreditNote-2.1.xsd` | `XSD/maindoc/` | validating built invoices and credit notes |
| `xsd/maindoc/UBL-DebitNote-2.1.xsd` | `XSD/maindoc/` | validating the DebitNote example only (no debit-note builder yet) |
| `xsd/maindoc/DIAN_UBL_Structures.xsd` | `XSD/maindoc/` | the `sts:DianExtensions` block, which the main XSDs only validate laxly |
| `fixtures/Consumidor Final.xml`, `CreditNote.xml`, `DebitNote.xml` | `Ejemplificaciones/XMLs de ejemplo/` | golden examples |

Not vendored: `UBL-ApplicationResponse-2.1.xsd`, `UBL-AttachedDocument-2.1.xsd`, the other
examples, the code lists and the anexo PDF (consult the toolbox for those).

## SHA-256

Group hash = SHA-256 of the output of `sha256sum -- <file>` for each file of the folder in
`LC_ALL=C` order, run inside that folder.

| Group | Group hash |
|---|---|
| `xsd/common` | `a2788d4e903a9cf6cc94ac3fcdc62f5a2517a4e6019679936b636e2d048ab1cb` |
| `xsd/maindoc` | `7ba355e7896ef9450233d95080ef6a1da23b5405912cea2867a44ce21f20ff98` |
| `fixtures` | `720602a763e613aab8bf011395d47d64481233a7e79efe9a60e18770f42a9c3d` |

| File | SHA-256 |
|---|---|
| `xsd/common/CCTS_CCT_SchemaModule-2.1.xsd` | `dd546e4809df86b6445589f69f0d6c9df162840ae386574ddfc1da7638103e15` |
| `xsd/common/UBL-CommonAggregateComponents-2.1.xsd` | `939172ad8dd057cd403e7f763f6532184dd5ed4b9de24c42ebb35db4792ba613` |
| `xsd/common/UBL-CommonBasicComponents-2.1.xsd` | `bd4ad043ee1d9da1c7f8018dabf739cfafdfb59143d0d16b9ef769e6b7c408a7` |
| `xsd/common/UBL-CommonExtensionComponents-2.1.xsd` | `ad7a4e490978adfbcfc5ec0bb20941cf11ac960ccf0c4de8791a7c731a8dbe87` |
| `xsd/common/UBL-CommonSignatureComponents-2.1.xsd` | `3db472305f029bba5c1ae157bfd0178f715c3f9b94bd8e6c557dbce5e88da874` |
| `xsd/common/UBL-CoreComponentParameters-2.1.xsd` | `8be3379dbdcbcc7802fafdd16bac72c48fff1c0bb364213a31a17911dd06100b` |
| `xsd/common/UBL-ExtensionContentDataType-2.1.xsd` | `fcee77a11870208e6377ea6311b9f2a050bca24bdad8606ea02d71e9f9e72f8d` |
| `xsd/common/UBL-QualifiedDataTypes-2.1.xsd` | `7dcb156e610239c97ae70940cf4653b88e48c3595bf5f56a2204a32e2893e6cf` |
| `xsd/common/UBL-SignatureAggregateComponents-2.1.xsd` | `17bb6b62d709b4fd81449a37655af36aa6a1276ad4fdb1b2e249a5ed4b7c2172` |
| `xsd/common/UBL-SignatureBasicComponents-2.1.xsd` | `cef924d7ba3d1d8ade14469325cde1364f8c174e46f0198ec02da8e9e748a489` |
| `xsd/common/UBL-UnqualifiedDataTypes-2.1.xsd` | `09052d406b4293e2a5f9c2bfee6df10ad4d8d5f0b36e24a6349d7f7936d89eb6` |
| `xsd/common/UBL-XAdESv132-2.1.xsd` | `a4f726bcf8cc3f7d9ffa4dab99e005535a8e8b60dced1e5d94578d2e05afa96e` |
| `xsd/common/UBL-XAdESv141-2.1.xsd` | `1fa4625e9cefcb7a9abb5ac1b64315547450031eece8a55bd584e4ba4b79dbc1` |
| `xsd/common/UBL-xmldsig-core-schema-2.1.xsd` | `101909c9f06456d61ddcc4fb982f1d40dc357b439f393b1a2eb46e42acd60809` |
| `xsd/maindoc/DIAN_UBL_Structures.xsd` | `41ead5af3ea44f1014be098061c62f8d1bfd7f7b8726997836b66e8955036a2c` |
| `xsd/maindoc/UBL-CreditNote-2.1.xsd` | `21eee9df7418a4ec2a26d92ad80c9b41d5e884959a698793311d2c5c6754c4b0` |
| `xsd/maindoc/UBL-DebitNote-2.1.xsd` | `ea5303c2191dfb579d6d53a66e41094020f33dca0531086da1bd62f722202da0` |
| `xsd/maindoc/UBL-Invoice-2.1.xsd` | `40fae8cb436f3a9506d7acce65ba162caef3b0bed4d5cbc0992b2153ded4edf4` |
| `fixtures/Consumidor Final.xml` | `3843e998516f1034573d1b2df6954ff3467a0f1883e3f7ee03e4c1687ca514b5` |
| `fixtures/CreditNote.xml` | `479374b5f626453480fbf5fde226cabeb3d88e6ccb0f1c133ce7b90ac6111b06` |
| `fixtures/DebitNote.xml` | `e8617ce3964d497d8aae47f68fd9ece5ccc6187c1ea558da0f2a21542276de04` |

## Known defects of the DIAN schemas (kept as shipped)

- `ext:ExtensionContent` is `xsd:any` with lax processing and `minOccurs=1`: a stray element inside
  `sts:DianExtensions` passes the main XSDs, and an empty `ExtensionContent` is invalid. The unsigned
  builder output therefore contains an empty signature slot that the tests fill with DIAN's example
  `ds:Signature` before validating, and the DIAN extension block is validated separately against
  `DIAN_UBL_Structures.xsd`.
- `DIAN_UBL_Structures.xsd` types `ProviderID@schemeID` / `AuthorizationProviderID@schemeID` as a
  document-type enumeration, while anexo FAB22/FAB34 and DIAN's own examples put the NIT's DV there.
  The test helper ignores that single facet error.
