# DESIGN-001: Fiscal Platform & Conversational Accounting Agent

**Issue:** POS-FISC-001
**Status:** Approved at the review gate 2026-11-18 (Gandhi Olavi). TASKS breakdown stays blocked on OQ-1/1a, OQ-2 and OQ-3 — see [Gate record](#gate-record).
**Owner:** Gandhi Olavi (Automatizate LLC)
**Date:** 2026-06-10
**Level:** 1 (Design Doc — cross-domain work)
**Repos affected:** `pos-modernization` (primary), `radian` (library extraction source), `wira` (agent domain pack), `ApiFacturame` (legacy reference)

---

## 1. Context

Automatizate will build and commercialize a product that lets Colombian merchants (and Automatizate's own entities as tenant zero) manage electronic invoicing and basic fiscal obligations through a conversational agent, backed by a multi-tenant fiscal engine with direct DIAN integration.

Drivers:

- Per-document cost of third-party providers (Plemsi: 88 COP/doc) is unviable at POS ticket volume (documento equivalente electrónico per ticket).
- Odoo Enterprise `l10n_co_dian` removes per-document cost but is Enterprise-only; hosting Enterprise for third parties carries licensing constraints and per-user cost. Eliminated.
- The "software propio" operation mode registered per tenant before DIAN is a validated multi-tenant pattern (precedent: Odoo's own model — each company registers Software ID/PIN under its NIT).
- Existing assets cover significant ground: `radian` (XML parsing, CUFE validation, NIT/DV utils, RADIAN events, Plemsi adapter, multi-tenant Prisma schema), `pos-modernization` (NestJS modular backend with auth, companies, sales, inventory, notifications), `ApiFacturame` (UBL document models, legacy reference), `puc` (chart of accounts data).

## 2. Decisions (locked in brainstorm 2026-06-10)

| # | Decision |
|---|----------|
| D1 | Engine first: own DIAN emission engine is the critical-path project. |
| D2 | Per-tenant DIAN habilitación as **software propio** (no proveedor tecnológico path in v1). |
| D3 | No ERP in v1. Ledger lives inside the fiscal context. ERP integration deferred behind a port (ADR-005). |
| D4 | Fiscal engine is a **bounded context inside the pos-modernization modular monolith**, not a new service (ADR-001). |
| D5 | Emission behind a port: Plemsi adapter operative today, direct-DIAN adapter built in parallel; migration per tenant is a config switch. |
| D6 | Reception is its own subdomain with multiple acquisition adapters; email ingestion is the v1 automated channel. |
| D7 | Ledger v1 scope: libro de ventas, libro de compras, IVA por periodo, retefuente engine (capability-gated by tenant fiscal profile). |
| D8 | Purchases registration flow (cuentas por pagar light) with agent-assisted supplier→SKU matching. |
| D9 | Agent delivered as a Wira domain pack (`domains/accounting/`), channel WhatsApp. Reads are free; all writes are proposals requiring human confirmation. |
| D10 | Product prepares supporting figures for formularios 300/350. It does **not** file declarations. Legal boundary stated in product terms. |
| D11 | Régimen ordinario and Régimen Simple both in scope; obligations gated by tenant fiscal profile derived from RUT. |

## 3. Bounded contexts

```
pos-modernization backend (modular monolith)
├── modules/
│   ├── auth, users, companies, notifications   (existing — shared kernel candidates)
│   ├── sales, inventory, products, customers   (existing — POS context)
│   └── fiscal/                                 (NEW bounded context)
│       ├── emission/        — UBL build, signing, CUFE/CUDE, EmissionPort
│       ├── reception/       — acquisition adapters, AttachedDocument parsing, RADIAN events
│       ├── ledger/          — sales/purchases books, VAT periods, retefuente engine
│       ├── third-parties/   — fiscal counterparties (NIT, RUT responsibilities)
│       └── fiscal-profile/  — per-tenant régimen, responsibilities, habilitación state
wira
└── domains/accounting/                          (agent domain pack)
```

### Context boundaries (non-negotiable)

- `fiscal/` never imports internals of `sales`, `inventory`, or `customers`. Communication POS→fiscal is via domain events or public interfaces only (e.g., `SaleClosed` → fiscal emits documento equivalente).
- **`ThirdParty` is a fiscal aggregate distinct from POS `Customer`.** Customer = loyalty/purchase history. ThirdParty = NIT, DV, RUT responsibilities, notification address. They may reference each other; they never merge.
- GitNexus blast-radius checks enforce boundary integrity over time.

## 4. Architecture

### 4.1 Emission

- `EmissionPort` with two adapters:
  - `PlemsiAdapter` — extracted from `radian` / `ApiFacturame` patterns; operative from day one.
  - `DianDirectAdapter` — UBL 2.1 per anexo técnico, XAdES signing, CUFE/CUDE, set de pruebas, contingencia numbering. Built in parallel; per-tenant switch via config.
- Document types v1: factura electrónica de venta, notas crédito/débito. **Documento equivalente POS removed from scope 2026-12-11 (owner decision).** Documento soporte: evaluate for v1.1.
- Certificate management: per-tenant digital certificate, renewal alerting. **Custody model is provisional pending ADR-007** — the AES-256-GCM-at-rest pattern from Tribuno credentials is the working assumption, not a decision. Until ADR-007 lands, no real tenant signing key may be persisted: Phase 1 scaffolding uses test certificates only, behind a custody interface that both an encrypted software keystore and an HSM can satisfy.

### 4.2 Reception

- `ReceptionPort` with adapters, in delivery order:
  1. Manual XML upload, single + batch (exists in `radian`; port the parsing libs).
  2. **Email ingestion (v1 automated channel):** dedicated inbox per tenant or forwarding address; parse ZIP → AttachedDocument XML + PDF. Incremental improvement over current user habit (invoices already arrive by email; users upload manually today).
  3. Provider reception API (Plemsi) — deferred, cost-bearing.
  4. DIAN portal scraping — deferred, fragile (SIUGJ lesson applies).
- RADIAN events (acuse, recibo, aceptación) — port from `radian`.

### 4.3 Ledger

- Sales book: derived from emitted documents (VAT breakdown already in UBL).
- Purchases book: derived from received + confirmed documents.
- VAT by period: aggregation honoring tenant periodicity (bimestral/cuatrimestral/Simple rules — pending accountant validation, OQ-1).
- **Retefuente engine:** deterministic rule tables — concepto, tarifa, base mínima in UVT, party qualifications — **versioned per fiscal year** (UVT changes annually). Calculation proposed at purchase registration; capability active only for tenants flagged agente retenedor in fiscal profile.
- Outputs: supporting reports for formularios 300 and 350. No filing (D10).

### 4.3.1 Fiscal rule catalog vs tenant fiscal profile (two layers)

- **Fiscal Rule Catalog (global, Automatizate-owned):** the normative layer — obligations per régimen, retefuente conceptos/tarifas/bases, VAT periodicity thresholds (UVT), due-date calendar. Versioned per fiscal year. Single source of truth, validated via OQ-1. Tenants never edit this layer.
- **Tenant Fiscal Profile (per tenant):** parameters selecting the applicable subset of the catalog — régimen (ordinario/Simple), RUT responsibility codes, agente retenedor flag, VAT periodicity (system-derived from prior-year gross income in UVT, tenant-confirmed, not free choice).
- **RUT-seeded onboarding:** the RUT is a standardized PDF. At onboarding the agent receives it via WhatsApp, extracts NIT, régimen, and responsibility codes, and proposes the pre-filled fiscal profile for confirmation. Misconfiguration risk shifts from tenant data entry to a confirm-or-correct flow.
- Ledger and retefuente behavior = `catalog(year) × profile(tenant)`. No tax logic lives in tenant configuration.

### 4.4 Purchases flow & inventory automation

- Received invoice → agent notifies via WhatsApp → merchant confirms → purchase registered.
- Supplier item → internal SKU mapping table, built incrementally: first occurrence proposed by similarity (LLM-assisted), confirmed via chat; subsequent occurrences automatic.
- Confirmed purchase → stock movement in POS inventory module (via public interface/event, not direct service call).
- New cost detected → agent proposes retail price adjustment per margin rules. Confirmation required.

### 4.5 Agent (Wira domain pack)

- PydanticAI, schema-first. Channel: WhatsApp (Wira infrastructure).
- Tool surface over fiscal module's public API: queries unrestricted (sales, pending acuses, VAT position, document status); mutations always proposal + confirm (mirror of Janus pattern).
- Tenant isolation inherited from Wira tenancy; fiscal data scoped by `business.tenant`.

### 4.6 Observability

- Per OBSERVABILITY-STANDARD.md: OTel from day one, namespace `automatizate`, served entity as `business.tenant` span attribute. Logfire (agent, Python) + OTel Node SDK (fiscal module, TS) → shared Collector → OpenObserve.

## 5. ADRs

### ADR-001: Fiscal engine as bounded context in the modular monolith (not a new service)
**Decision:** Build `fiscal/` inside pos-modernization's NestJS backend.
**Rationale:** Reuses auth, companies (tenancy seed), notifications, scaffolding; right-sized for a solo developer; avoids premature microservices.
**Consequences:** Repo identity shifts from "POS" to "Automatizate platform" (rename pending, OQ-5). Extraction path documented: fiscal depends on nothing POS-internal, so it can be deployed independently later without rewrite.

### ADR-002: No ERP in v1
**Decision:** Ledger capabilities (D7) implemented natively in `fiscal/ledger`.
**Rationale:** v1 scope (sales/purchases books, VAT, retefuente) is derivable data plus deterministic rule tables; an ERP for three views is over-engineering.
**Trigger to reopen:** demand for nómina, full NIIF accounting, or medios magnéticos.

### ADR-003: Own DIAN emission behind a port, Plemsi as bridge adapter
**Decision:** `EmissionPort` with PlemsiAdapter (now) and DianDirectAdapter (built in parallel).
**Rationale:** 88 COP/doc kills unit economics at POS volume; per-tenant software propio habilitación is a validated pattern; the port de-risks the build — production traffic flows through Plemsi until the direct adapter passes habilitación per tenant.

### ADR-004: Email ingestion as primary automated reception channel
**Decision:** Inbox/forwarding ingestion over DIAN portal scraping or provider APIs.
**Rationale:** No usable public DIAN pull API for received documents; email delivery is the de-facto universal channel; matches existing user habit; scraping a government portal is fragile (Tribuno/SIUGJ precedent).

### ADR-005: ERP choice (Odoo Community + OCA vs Frappe/ERPNext) deferred
**Decision:** Deferred behind `AccountingExportPort`. Licensing is not a deciding factor (LGPL/GPL impose no SaaS obligations); decisive factors when reopened: Colombian localization maturity (OCA advantage) vs full free accounting (ERPNext advantage) vs team expertise (Odoo advantage).

### ADR-006: ThirdParty as a fiscal aggregate, separate from POS Customer
**Decision:** No shared customer entity across contexts.
**Rationale:** Different invariants (loyalty vs tax identity); merging them couples contexts and corrupts both models.

### ADR-007: Certificate & signing-key custody — ACCEPTED 2026-11-10 (option A, see proposals doc)
**Status:** Accepted by Gandhi Olavi on 2026-11-10: envelope-encrypted software keystore behind the custody interface, six mandatory controls, KMS/HSM as a later drop-in. Open items: CA/accountant to confirm third-party custody is allowed. (Previously: Open.) Raised at the review gate (§9, R3); must be decided before Phase 4 and before any real tenant signing key is persisted.
**Proposal drafted 2026-11-10, accepted the same day:** [`2026-11-10-fisc-001-gate-proposals.md`](2026-11-10-fisc-001-gate-proposals.md). 
**Question:** HSM vs encrypted software keystore; key issuance, rotation and revocation; the non-repudiation record tying a signature to the authorizing confirmation.
**Why it is not already settled by §4.1:** §4.1's AES-256-GCM-at-rest line is a working assumption carried over from Tribuno credentials. Holding tenant signing keys means holding the ability to emit legally binding documents on their behalf — a larger exposure than the D10 filing boundary, and one that a credentials-storage pattern was never scoped to cover.

## 6. Phasing (high level — TASKS doc to follow after review gate)

- **Phase 0 — Validation (blocking):** accountant session (OQ-1); per-tenant habilitación operational dry run with one real NIT (OQ-2); certificate cost model (OQ-3).
- **Phase 1 — Fiscal foundation:** `fiscal/` module skeleton, fiscal-profile, third-parties, EmissionPort + PlemsiAdapter (lib extraction from radian), sales book + VAT view. Tenant zero: one Automatizate entity invoicing through it.
- **Phase 2 — Reception & purchases:** manual upload port, email ingestion, purchases book, supplier→SKU matching, inventory stock-in automation.
- **Phase 3 — Agent:** Wira `domains/accounting/` pack — queries first, then confirmed mutations (emit, register purchase, price adjustment).
- **Phase 4 — DIAN direct:** DianDirectAdapter through habilitación with tenant zero; per-tenant migration switch; retefuente engine.
- Both 3 and 4 depend only on Phase 1–2 ports, so they are technically independent — but **Phase 4 is not freely swappable with Phase 3** (§9, R1). Every documento equivalente emitted before `DianDirectAdapter` passes habilitación *per tenant* bills at Plemsi's 88 COP/doc, the cost D1 exists to eliminate; deferring Phase 4 behind Phase 3 extends a negative-margin runway at POS volume. Reordering is a commercial decision that requires an interim margin plan stated at the gate, not a free scheduling choice.

## 7. Risks

| Risk | Mitigation |
|------|------------|
| Anexo técnico versioning by DIAN | Adapter isolation; version pinned per tenant habilitación; monitoring of DIAN resolutions |
| DIAN platform downtime | Contingencia numbering support in DianDirectAdapter from design |
| Per-tenant onboarding collapses into manual support | Productize habilitación as a guided wizard (Phase 4 prerequisite) |
| Supplier→SKU matching accuracy | Human confirmation on first occurrence; mapping table is tenant-owned ground truth |
| Solo-dev bandwidth across 8 active projects | Phasing with hard gates; Kairos v2 orchestration once specs sync to Plane |
| Legal exposure on tax figures | D10 boundary in terms of service; reports labeled as "soporte para revisión del contador" |

## 8. Open questions (blocking before TASKS)

- **OQ-1:** Accountant validation — feeds the **Fiscal Rule Catalog v2026**: exact report set per régimen (ordinario vs Simple), VAT periodicity thresholds, retefuente applicability and conceptos. *Owner: Gandhi. External. Output is catalog seed data, not per-tenant config.*
- **OQ-1a:** Régimen Simple retención/retefuente exclusions in the catalog — RST payers are generally **not** agentes de retención de renta (§9, R4). *Sub-item of OQ-1; must be on the accountant-session agenda.*
- **OQ-2:** Real habilitación flow timing/cost as software propio for one tenant (set de pruebas, rangos, certificate issuance). *Owner: Gandhi. External.*
- **OQ-3:** Digital certificate unit cost per tenant per year → pricing model input.
- **OQ-4:** Product name (commercial) and service namespace.
- **OQ-5:** Repo rename / identity (`pos-modernization` → platform name) and CLAUDE.md/CONTEXT.md updates for agent consumption.
- **OQ-6:** Wira domain pack interface contract — confirm against current Wira tool-registration conventions (audit `wira` repo before Phase 3 spec).
- **OQ-7:** Documento soporte (purchases from non-obligated suppliers) — v1.1 or Phase 2?
- **OQ-8:** POS emission mode — sync-blocking on the sale path vs async on `SaleClosed`, with contingencia fallback and failed-emission reconciliation (§9, R6). *Answer required before Phase 1 emission is built: the sync choice blocks checkout when DIAN is unavailable mid-shift.* **ANSWERED 2026-11-10 (Gandhi Olavi): async via transactional outbox, default;** still to verify with the accountant: delivery-before-validation per document type. Details: [`2026-11-10-fisc-001-gate-proposals.md`](2026-11-10-fisc-001-gate-proposals.md).

---

## 9. Review-gate engineering assessment (2026-07-09, Claude Code)

**Verdict: architecture is sound and approvable in shape; do NOT flip to TASKS
until the three gate conditions below close.** The load-bearing decisions —
emission/reception behind ports (ADR-003/004), fiscal as a bounded context in
the monolith (ADR-001), the Catalog(global, year-versioned) × Profile(tenant)
split (§4.3.1), ThirdParty≠Customer (ADR-006), and the D10 "prepare figures,
don't file" boundary — are the right calls and should not be relitigated.

### Gate conditions (block the TASKS breakdown)
1. **OQ-1 must yield a v2026 Fiscal Rule Catalog skeleton** — it is a *Phase 1*
   input, not just Phase 4. The sales/VAT view cannot be correct without it, so
   Phase 1 is partially blocked on OQ-1, not merely Phase 0.
2. **Signing / set-de-pruebas spike** — one document accepted in DIAN set de
   pruebas (UBL 2.1 per anexo técnico + XAdES + CUFE) *before* any Phase 4
   timeline is committed. This is the single largest schedule risk and §4.1
   currently lists it as a one-liner.
3. **Certificate-custody ADR (ADR-007, now open in §5)** — see below.

### Ranked risks / gaps (surfaced at review)
R1, R3, R4 and R6 have since been folded into the canonical sections — the
phase-swap constraint (§6), ADR-007 (§5), OQ-1a and OQ-8 (§8), and the custody
caveat in §4.1. R2, R5 and R7 remain review-log entries only; §1–8 do not yet
reflect them.

| # | Gap | Why it matters | Suggested action |
|---|-----|----------------|------------------|
| R1 | Unit economics unsolved until Phase 4 | Plemsi 88 COP/doc keeps flowing in prod until `DianDirectAdapter` passes habilitación *per tenant*; at POS DE volume that is a long negative-margin runway | Treat Phase 4 as **not** freely swappable with Phase 3 (revises §6); state interim margin plan at gate |
| R2 | XAdES/CUFE/set-de-pruebas underspecified | Where most DIAN builds bleed time; unestimated | Gate condition #2 spike |
| R3 | Certificate custody | Holding tenant signing keys ⇒ ability to emit legally-binding docs on their behalf — larger exposure than the filing boundary | Gate condition #3 (ADR-007): key custody (HSM vs software keystore), issuance, revocation, non-repudiation |
| R4 | Régimen Simple retención semantics | RST payers are generally **not** agentes de retención de renta; catalog must encode RST exclusions | Add as explicit OQ-1 sub-item |
| R5 | Email reception is untrusted input (ADR-004) | ZIP/XML from email → XXE, zip bombs, spoofed-sender forged AttachedDocuments; no genuineness check stated | Require CUFE verification vs DIAN + sender allowlist + dedup; verify `radian` already hardens this before "port the parsing libs" |
| R6 | POS-scale emission mechanics | Failed-emission reconciliation, contingencia numbering when DIAN is down mid-shift, gapless resolución-de-numeración consumption, DIAN rounding rules — all classic set-de-pruebas rejection causes | Add an emission-integrity section to §4.1 before Phase 1 |
| R7 | Agent write-confirm audit trail | A WhatsApp "sí" authorizing a legally-binding emission needs a non-repudiation record | Immutable confirmation log tied to the emitted CUFE (extends D9) |

### Additions folded into the canonical sections
- **Phase 3/4 ordering** (per R1): §6 no longer permits a free swap — Phase 4
  deferral is a commercial decision requiring an interim margin plan at the
  gate, because Plemsi's 88 COP/doc keeps billing until `DianDirectAdapter`
  passes habilitación per tenant.
- **ADR-007 — Certificate & signing-key custody** (per R3): added to §5 as an
  open ADR blocking Phase 4; §4.1 now marks the custody model provisional and
  bars persisting real tenant signing keys until it lands.
- **OQ-1a** — Régimen Simple retefuente/retención exclusions in the catalog
  (R4): added to §8 as a sub-item of OQ-1.
- **OQ-8** — POS emission mode: sync-blocking vs async-on-`SaleClosed` with
  contingencia fallback and reconciliation (R6): added to §8.

### Coupling note for this repo
OQ-5 (rename `pos-modernization` → platform) touches the RBAC / Kairos /
CLAUDE.md machinery. The `accountant` role parked in PR #25
(`system-roles.ts`, marked "reserved for M5 fiscal work") is the first fiscal
footprint already landed in this repo — M5 and the RBAC work are coupled at
that seam. Gate the `accountant` route wiring on this spec's approval.

---
*Next step per workflow: review/approval gate (Telegram), then TASKS breakdown synced to Plane.*

---

## Gate record

**Review gate held 2026-11-18. Outcome: approved, TASKS breakdown blocked.** Decided by Gandhi Olavi. The §9 verdict stands: architecture approvable in shape, with the three gate conditions below.

| Gate condition (§9) | State | Evidence |
|---|---|---|
| 1. OQ-1 yields the v2026 Fiscal Rule Catalog skeleton | **Waived by the owner 2026-11-18, not answered** | No accountant session will be held. The catalog has no validated source; see "Owner inputs" below. The [agenda](2026-11-09-fisc-001-accountant-session-agenda.md) stays for later use. |
| 2. Signing / set-de-pruebas spike | **Met 2026-11-18** | [Result](2026-11-09-fisc-001-signing-spike-plan.md#result): one factura accepted on the first send (PR #101). Covers the factura only: not notas, the POS equivalent, contingencia or production. Signed with the owner's own real certificate for his own NIT, not a test one (see the Result's deviation note). |
| 3. ADR-007 key custody | **Accepted 2026-11-10** | Option A, six controls. CA/accountant check on third-party custody still open (agenda §7). |

**Other blockers for the TASKS breakdown (SPEC-FISC-001):** none left as of 2026-11-18, see "Owner inputs" below. OQ-8 is answered (async outbox); delivery-before-validation per document type stays VERIFY.

**R1 (interim margin plan): resolved.** Phase 4 stays ahead of Phase 3 as in §6, so Plemsi's 88 COP/doc is removed as early as possible. No interim cost cap is needed, since Phase 3 is not run first. If this order is ever reversed, an interim margin plan has to be stated at that point.

**Not decided here:** OQ-4 to OQ-7 (product name, repo rename, Wira pack contract, documento soporte) are not gate blockers. Phase 0 was closed by owner decision on 2026-11-18 (below).

### Owner inputs added after the gate (2026-11-18)

**OQ-1/1a waived, not answered.** The owner decided not to hold the accountant session. Nothing in OQ-1/1a was answered: report set per régimen, VAT periodicity, retefuente conceptos and bases, Régimen Simple exclusions (R4), delivery-before-validation per document type, numbering/contingencia rules and third-party certificate custody all stay **unvalidated and marked VERIFY**. The exposure is limited by D10 (the product prepares supporting figures and does not file) and by labelling every tax figure "soporte para revisión del contador" (§7). Any rule that ships must cite its norm; one without a source stays VERIFY in the catalog.

**Commercial inputs (owner statements, not validated).** Intended price: **50 to 200 COP per generated document, by volume**. Today 3 customers pay Plemsi 88 COP per document. So the 50 COP tier is below Plemsi's cost per document, which reinforces R1 (Phase 4 before Phase 3, as decided). Arithmetic only, if the platform bears the certificate (140,000 COP per tenant per year): it takes about 2,800 documents a year per tenant at 50 COP, or 700 at 200 COP, to cover the certificate alone, before hosting and support.

**New requirement: the engine must be an API usable by any other app the owner builds**, not only this POS. This touches **ADR-001 and D4** (fiscal as a bounded context inside the POS monolith, "not a new service"), which were approved without it. **Decided by the owner 2026-11-18: it stays inside the monolith (ADR-001 unchanged) behind a public, versioned API, and is extracted to a service only when a second app needs it.** What it implies for the TASKS breakdown: an API-first contract (OpenAPI), credentials per consuming app that are separate from POS user JWTs, idempotency keys on emission, tenant scoping by company, and a way for callers to learn the result of an asynchronous emission (OQ-8: status endpoint and/or webhook).

**OQ-2 and OQ-3 closed by owner decision (2026-11-18), on owner-reported figures, not measured.** OQ-2: about 15 minutes and up to ~100,000 COP for the DIAN registration and configuration. OQ-3: SOENAC certificate, 140,000 COP for 1 year, IVA included, `.p12`. Not covered and accepted as such: the production switch, an own numbering resolution, volume pricing, and the CA's terms on third-party custody (ADR-007 VERIFY). **The TASKS breakdown is unblocked; it does not exist yet.**

**One certificate for all customers: not viable under D2.** See the [research note](2026-11-18-fisc-001-shared-certificate-research.md): DIAN rule ZE03 rejects a document whose issuer differs from the certificate's owner; signing for others is the Proveedor Tecnológico model (Res. 165/2023 art. 55: 20,000 UVT patrimonio, ISO 27001, Colombian sociedad). Per-tenant certificates under ADR-007 stay the design.
