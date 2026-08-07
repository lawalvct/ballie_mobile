# Ballie Mobile — Complete Development Roadmap

> Living product and engineering plan for bringing Ballie's proven web workflows to Android and iOS with dependable offline support.

| Item | Value |
| --- | --- |
| Plan status | 1.0 implementation milestone complete; beta and store-release validation remain |
| Last reviewed | 6 August 2026 |
| Mobile repository | `C:\laragon\www\ballie_mobile` |
| Backend/web repository | `C:\laragon\www\ballie` |
| Current mobile version | `0.1.0` |
| Mobile runtime | Expo SDK 57, React Native 0.86, TypeScript |
| Android application ID | `com.ballietechnology.ballie` |
| iOS bundle ID | `com.ballietechnology.ballie` |
| API base | `https://ballie.co/api/v1` in production |

This document is the single roadmap for product scope, offline behaviour, backend work, mobile implementation, testing, and store release. Update it whenever an API contract, scope decision, or release gate changes.

## Implementation milestone — 6 August 2026

The approved 1.0 daily-operation journeys are now implemented across the mobile and Laravel repositories. This milestone includes capability-gated authentication/bootstrap, encrypted user-and-tenant-scoped offline storage, bidirectional sync and conflict recovery, dashboard and search, CRM entities, quotations and invoices, inventory workflows, POS, attendance, report snapshots, notifications, document sharing, settings/support handoffs, and Android safe-area handling.

The implementation quality gates completed at this milestone are:

- Mobile TypeScript, lint, Jest (4 suites / 9 tests), and Expo Doctor (20/20 checks).
- Laravel mobile-focused test suite (70 tests / 422 assertions).
- Local Android release APK generation and signature/package inspection.
- One approved EAS internal Android APK build completed as the shared release-candidate artefact (`d8f4e99f-1317-4e51-80f4-8329d2548b09`, version code 2).

This is an implementation milestone, not approval for public-store production. Physical-device regression, named beta acceptance, iOS/TestFlight validation, accessibility/performance audits, privacy/store declarations, production AAB signing, and staged store rollout remain Phase 7 release gates.

---

## 1. Executive decisions

1. **Keep the current Expo foundation.** It is a good modern starting point; a second rewrite would add risk without solving a product problem.
2. **Build a mobile companion, not a desktop screen clone.** Mobile parity means users can complete the important job safely, even when the arrangement differs from the web application.
3. **Offline-first is selective, not universal.** Safe creation and field operations can work offline. Irreversible financial, payroll, security, subscription, and configuration actions remain server-authoritative and initially require connectivity.
4. **Security and sync hardening are Phase 0 release gates.** Feature expansion must not proceed on top of inconsistent API permission checks or unreliable pagination/deletion behaviour.
5. **Ship valuable vertical slices.** Each slice includes UI, local data, API, permissions, sync, tests, analytics, error handling, and documentation. A screen without these pieces is not complete.
6. **Release 1.0 focuses on the documented mobile promise:** dashboard, customers/vendors, products, quotations/invoices, core inventory, POS, attendance, cached reports, notifications, and essential settings/support.
7. **All web modules remain represented in this roadmap.** Lower-frequency or high-risk administration workflows are scheduled after 1.0 or get a safe authenticated web handoff.
8. **Android and iOS are one product.** Every release candidate must be exercised on both platforms even if Android is distributed first.
9. **Operational screens are tenant-branded.** Ballie branding is limited to splash and login; authenticated work surfaces use the company logo/name or a readable company monogram.
10. **Cloud-build quota is product-controlled.** Do not submit an EAS build unless the product owner explicitly requests or approves that build.
11. **Local Android builds are the default during development.** Use the installed Android Studio/SDK and Gradle for device builds; reserve EAS builds for explicitly approved shared/release artefacts.

---

## 2. Why this plan is necessary

The codebase already has more than a demo foundation:

- SecureStore-backed sessions and SQLCipher-encrypted SQLite.
- Global login that resolves the account's single company.
- Device registration, bootstrap, pull, push, outbox idempotency, server versions, and persisted conflicts.
- Background sync scaffolding and an EAS-linked Android preview build.
- A working four-area shell: Dashboard, Accounting, CRM, and More.
- Strict TypeScript, Expo Router typed routes, React Query, Zustand, React Hook Form, and Zod.
- Passing TypeScript, lint, Jest, Expo Doctor, and Android bundle checks at the foundation milestone.

The web platform is broad, but its readiness is uneven:

- The Laravel tenant API exposes roughly 421 routes.
- The offline sync registry currently defines 21 tables, concentrated around CRM, catalogue/inventory masters, invoices/quotations, stock journals, and POS.
- Local product documentation contains 71 user-facing Markdown pages and 149 screenshots.
- Accounting, inventory, payroll, onboarding, and dashboard workflows are documented most deeply.
- CRM, POS, banking, procurement, projects, e-commerce, reports, audit, support, settings, and tax need additional controller/UI verification before claiming full parity.

Therefore, the plan treats the Laravel behaviour and tested API contracts as authoritative. Documentation is a feature inventory and UX reference, not proof that every workflow is production-ready.

---

## 3. Product vision

Ballie Mobile should let an SME owner or staff member understand the business, capture work at the point it happens, and continue safely through poor connectivity. When connectivity returns, the app should reconcile with Ballie Web without duplicates, silent data loss, or accounting differences.

### Primary outcomes

- See today's business position quickly.
- Find customers, vendors, products, documents, and balances quickly.
- Create quotations, invoices, receipts, sales, stock counts, and attendance records in the field.
- Continue approved workflows offline and know exactly what is pending.
- Receive actionable alerts for payments, overdue invoices, low stock, orders, and approvals.
- Preserve the same tenant, role, module, currency, tax, stock, and financial-year rules as the web application.

### Product success measures

| Area | Initial target |
| --- | --- |
| Reliability | At least 99.5% crash-free sessions during beta and 1.0 |
| Data integrity | Zero duplicate server documents from retried mobile mutations |
| Sync clarity | Every local write visibly shows Draft, Pending, Synced, Failed, or Conflict |
| Offline continuity | Supported workflows survive force-close, restart, and reconnection |
| Performance | Cached Home usable in under 3 seconds at p75 on a representative low-end Android device |
| Search | Local customer/product search responds in under 150 ms for 10,000 records |
| Accessibility | Core journeys work with font scaling, screen readers, sufficient contrast, and 44-point touch targets |
| Release quality | Android internal and iOS TestFlight smoke tests pass for every release candidate |

Targets should be measured and adjusted using real beta telemetry, not assumed from simulator performance.

### Explicit non-goals for 1.0

- Reproducing every desktop table, report builder, and settings page on a small screen.
- Running payroll, completing statutory tax filings, restoring backups, changing payment gateways, or administering roles while offline.
- Allowing the device to assign canonical invoice/voucher numbers or independently post accounting entries.
- Depending on background execution for correctness; background work is opportunistic on both platforms.
- Supporting tablets, landscape-specific layouts, or a public web build in the first store release.

---

## 4. Target users and jobs

| User | Most important mobile jobs |
| --- | --- |
| Owner / CEO | Dashboard, cash position, receivables/payables, approvals, reports, alerts |
| Sales representative | Customers, products, quotations, invoices, payment capture, statements |
| Cashier | Open register online, scan/search products, complete sales, split payment, receipt, end-of-shift visibility |
| Store / inventory officer | Product lookup, stock by location, physical count, transfer/adjustment draft, low-stock alerts |
| Accountant | Invoices, receipts, expenses/vouchers, ledgers, reports, exception review |
| Procurement / project officer | Vendors, purchase orders, receipts, tasks, milestones, field expenses |
| Employee / supervisor | Attendance, leave, overtime, payslip/summary, approval actions |
| Tenant administrator | Workspace profile, device/session management, users/modules overview, support |

Role names do not grant access by themselves. The backend's tenant membership, subscription, enabled modules, and fine-grained permissions determine every visible screen and enabled action.

---

## 5. Mobile experience and information architecture

### Recommended stable shell

Keep four stable bottom tabs so the layout does not jump when a tenant disables a module:

1. **Dashboard** — alerts, recent activity, favourites, and quick actions.
2. **Accounting** — cash/bank overview, receivables/payables, accounting shortcuts, and reports.
3. **CRM** — customers, quotations, invoices, POS, and e-commerce orders when enabled.
4. **More** — inventory, vendors, procurement, projects, payroll, admin, audit, settings, support, and help.

A thumb-reachable **Create** action can open only the actions the current user may perform. Users may pin frequently used module shortcuts to Home, but tab positions stay stable.

This navigation choice must be frozen during Phase 0 after testing the three existing design boards. Do not expand routes until one model, icon set, type scale, spacing scale, and colour system are approved.

### Capability-driven navigation

The mobile bootstrap must return a server-authoritative capability snapshot containing:

- Tenant identity, status, onboarding state, and subscription entitlement.
- Enabled/disabled modules, including optional capabilities such as stock locations and online payments.
- User role and exact permissions.
- Base currency, locale, timezone, financial year, tax/rounding rules, and date/number formats.
- Sync schema version, minimum supported app version, and enabled mobile features.

The app uses this snapshot to hide inaccessible destinations and disable actions. This improves UX only; the server must enforce the same rules on every endpoint.

### Mobile UI rules

- Use cards, grouped lists, progressive disclosure, and bottom sheets instead of desktop-sized tables.
- Keep the primary action within thumb reach and show one obvious next step per screen.
- Use concise status chips consistently: Draft, Pending sync, Synced, Overdue, Posted, Paid, Failed, Conflict.
- Separate **business status** from **sync status**. An invoice may be business status `draft` and sync status `pending`.
- Always show `Last updated` on cached dashboards, reports, balances, and statements.
- Show a quiet offline banner and a persistent pending-count indicator; do not block supported offline work with repeated alerts.
- Make errors actionable: Retry, Edit and retry, Resolve conflict, Discard local draft, or Contact support.
- Preserve unsaved form work through navigation, keyboard changes, interruptions, and process restarts where reasonable.
- Design for 320–430 point phone widths, dynamic text, safe areas, keyboard avoidance, and both platforms.
- Either complete dark mode before 1.0 or force light mode. Do not advertise automatic theming while the component system is light-only.

---

## 6. Scope and parity model

### Coverage labels

| Label | Meaning |
| --- | --- |
| Native | The important workflow is designed and completed inside the app |
| Companion | Mobile supports common actions; complex setup remains on web |
| Cached | Timestamped read-only snapshot is available offline |
| Online | Native mobile screen exists but requires a live request |
| Web handoff | Open the exact authenticated web workflow safely |
| Deferred | Intentionally not available yet and communicated honestly |

### Offline levels

| Level | Behaviour |
| --- | --- |
| O0 | Online-only; no meaningful cached workflow |
| O1 | Cached read; refresh and mutations require connectivity |
| O2 | Offline draft/edit; server validates and finalises after sync |
| O3 | Offline transaction capture; append-only command syncs idempotently and produces authoritative server records |

### Complete module coverage matrix

| Module / capability | 1.0 target | Long-term mobile target | Offline | Current backend signal | Priority |
| --- | --- | --- | --- | --- | --- |
| Authentication / company | Native global login, automatic company resolution, logout, recovery, app lock | Session/device management and social login if justified | First login O0; later unlock cached | Foundation exists; auth security needs hardening | P0 |
| Dashboard | Cached summary, alerts, recent transactions, balances, top items, quick actions | Configurable widgets and favourites | O1 | Strong online API; partial report manifest | P1 |
| Global search | Customers, vendors, products, documents from local data | Cross-module ranked search and recent searches | O1/O2 data | Needs a mobile search contract for non-local modules | P1 |
| CRM customers | Native list/detail/create/edit, contact, balance summary | Activities, reminders, payments, imports | O2 CRUD | Online + sync CRUD ready | P1 |
| CRM vendors | Native list/detail/create/edit, contact, balance summary | Activities, payment workflows, statements | O2 CRUD | Online + sync CRUD ready | P1 |
| Products/services | Native catalogue, pricing, category/unit, barcode, stock summary | Images, variants/options, e-commerce fields | O2 create/edit | Core sync exists; stock is server-derived | P1 |
| Categories and units | Native management for permitted users | Complete parity | O2 | Sync create/update exists | P1 |
| Stock locations | Cached lookup and per-location stock | Location setup and transfers | O1 initially | Pull-only; management API gap | P1/P2 |
| Quotations/proposals | Native create/list/detail and conversion request | Edit, send, approve/reject lifecycle | O2 create | Offline create exists; broader actions online | P1 |
| Sales invoices | Native create/list/detail, overdue view, PDF/share | Edit, email, payment, post/unpost under policy | O2 create | Offline create only; online API strong | P1 |
| Customer payments | Online record/allocate in 1.0 | Safe append-only offline capture after contract | O0 then O3 | No offline mutation contract | P1/P2 |
| Accounting masters | Cached COA, account groups, voucher types | Restricted native maintenance | O1 | Pull exists; online APIs broad | P1 |
| Vouchers / expenses | Cached list and online create initially | Offline draft vouchers/expenses | O1 then O2/O3 | Voucher offline create is specialised; verify all types | P2 |
| Prepaid expenses | Web handoff | Companion workflow after dedicated API | O0 | Dedicated parity API missing | P3 |
| Financial years | Cached active year | Setup remains web-first | O1 | Dedicated parity API gap | P3 |
| Ledgers / day book / register | Cached/online views and exports | Filtered native reporting | O1 | Online surface uneven | P2 |
| Inventory overview | Stock totals, low stock, lookup, history | Rich filters and valuation snapshots | O1 | Online API strong | P1 |
| Stock journal | Create adjustment/transfer/consumption/production draft | Approval/posting online | O2 | Draft create sync exists | P1 |
| Physical stock | Native count sheets and offline line capture | Supervisor review/approval | O2 | Online workflow exists; offline contract missing | P1/P2 |
| Production history | Cached/online history | Native production commands if safe | O1 | No offline contract | P3 |
| POS | Native cart, barcode/search, customer, discounts, payments, receipt | Refund/void, richer hardware and shift tools | O3 sale with active session | Strong core; session open/close online; email TODO | P1 |
| Banking | Cached accounts/balances and online transactions | Deposits/transfers and reconciliation assistance | O1 | Online strong; no sync | P2 |
| Bank reconciliation | Native online companion | Remains online unless command contract is proven | O0 | Online exists | P3 |
| Procurement | PO list/detail/create draft, vendor lookup | Approval, send, receiving, vendor statements | O1/O2 later | API lacks complete lifecycle; no sync | P2 |
| Projects | Project/task/milestone views and field updates | Expense/time/attachment capture | O1/O2 later | Online API broad; no sync | P2 |
| E-commerce | Order alerts, list/detail, fulfilment status | Coupons and operational analytics | O1, online mutation | Online API broad; no sync | P2 |
| Store design/domain/gateway/payout | Web handoff | Select settings only; high-risk actions remain web-first | O0 | Online settings exist; sensitive | P3 |
| Payroll employee self-service | Employee profile, payslip/summary, attendance, requests | Leave, overtime, advances and announcements | O1/O2 by action | Online broad; identity/leave gaps | P1/P2 |
| Attendance | Clock/QR capture after identity fix | Offline capture with duplicate/time policy | O0 then O3 | Current arbitrary employee ID is unsafe; no sync | P1 blocker |
| Payroll management | Cached summaries and online approvals | Manager companion | O1/O0 | Online broad | P3 |
| Payroll processing / bank file | Online-only or web handoff | Keep server-authoritative | O0 | Online API broad | P3 |
| Reports | Cached dashboard, sales, inventory, financial, CRM snapshots | On-demand generate/export and favourites | O1 | Manifest covers 14 report snapshots | P1/P2 |
| Tax | Cached liabilities/status when API is verified | Filing preparation; submission remains online/web | O1/O0 | Online statutory surface; docs missing | P3 |
| Audit | Filtered cached/online activity list | Detail/export | O1 | Online; no sync | P3 |
| Admin users/roles | Online overview; web handoff for mutations initially | Selected secure native actions | O0/O1 | Critical authorization gap | P0/P3 |
| Module settings | Read enabled modules; web handoff to change | Owner-only native management later | O1/O0 | API exists but enforcement must be consistent | P0/P3 |
| Company/settings | Read/edit safe profile and preferences | Branding upload and device/session settings | O1/online update | API broad | P2 |
| Subscription | Status and renewal reminder | Plans/renewal through compliant web flow | O1/O0 | No tenant v1 API | P3 |
| Online payments | Payment status/links where relevant | Gateway/payout changes stay online/web | O1/O0 | Incomplete mobile contract | P3 |
| Support | Create/view/reply to tickets and attach diagnostics | Knowledge base when available | O2 draft, send online | No tenant v1 API | P2/P3 |
| Help/documentation | Curated embedded help and web links | Contextual help per screen | O1 selected content | Docs have broken/stale links to repair | P2 |
| Backup/restore | Explain and hand off to web | Remain web-only | O0 | No API; destructive/high risk | P3 |
| BallieAI | Deferred until privacy, value, and API contract are clear | Mobile assistant for safe read/draft actions | O0 | Not part of current mobile core | Later |

### Definition of 1.0 parity

Release 1.0 is ready when a permitted user can complete these journeys reliably:

- Sign in to the account's company, understand offline availability, and logout without cross-company leakage.
- Open a cached dashboard and see when it was last refreshed.
- Find, create, and edit customers/vendors and products while offline.
- Create a quotation or invoice offline, restart the app, reconnect, and receive exactly one canonical server document.
- Open a POS session online, complete sales during a network outage, print/share a local receipt, and sync once without duplicate accounting, payment, or stock effects.
- Look up stock and capture approved offline draft stock workflows.
- Capture attendance safely after employee identity and duplicate rules are implemented.
- View selected timestamped report snapshots and operational notifications.
- Inspect pending/failed/conflicted work and take a clear recovery action.

This is meaningful mobile parity for daily operations. The remaining matrix drives 1.1, 1.2, and later releases.

---

## 7. Offline-first contract

### Core rules

1. First authentication and initial tenant bootstrap require connectivity.
2. Later offline access uses the previously authenticated encrypted company data, optionally protected by biometric/PIN app lock. Biometrics unlock local data; they do not replace server authentication.
3. Every offline mutation gets a client UUID and unique `client_mutation_id` before it is committed locally.
4. The domain record and outbox entry are saved in one SQLite transaction.
5. The server owns canonical document numbers, posting, ledger effects, stock effects, balances, tax finalisation, and protected fields.
6. Monetary amounts use decimal strings or integer minor units with explicit currency precision; never JavaScript floating point for business calculations.
7. The app uses server-provided tax, discount, rounding, timezone, and financial-year rules backed by shared fixtures.
8. Pull must never silently overwrite a record with a pending local edit.
9. Deletes use tombstones and version checks; hard deletes cannot simply disappear from the feed.
10. Sync can run on launch, foreground resume, reconnect, manual refresh, and best-effort background execution. Correctness never depends on the background scheduler running.
11. One persistent sync lease prevents foreground and background engines from processing the same queue simultaneously.
12. Every cached balance/report displays freshness and remains clearly read-only offline.

### Sync state model

```text
local_draft
    -> queued
    -> sending
    -> acknowledged/synced

sending
    -> queued (retryable network/server failure with backoff)
    -> failed/dead_letter (non-retryable or maximum attempts)
    -> conflict (server version or business-rule mismatch)
```

The UI must expose pending, failed, and conflicted items globally and on each affected record.

### Conflict policies by domain

| Domain | Initial conflict policy |
| --- | --- |
| Tenant settings, permissions, module/subscription state | Server wins; refresh capabilities and remove inaccessible local views/data |
| Customer/vendor/product descriptive fields | Auto-merge only non-overlapping fields; otherwise show field-level choice |
| Price, tax, currency, financial year | Server validates; rejected draft returns actionable correction details |
| Quotation/invoice draft | Preserve local UUID; server assigns number; never merge line arrays silently |
| Posted accounting entry | Immutable on device; correction is a new authorised server command |
| POS sale | Append-only; never field-merge. Rejection becomes a cashier exception requiring review |
| Stock count/journal | Compare location/product/version per line; approval/posting remains online |
| Attendance | Preserve device timestamp and server-received timestamp; deduplicate by mutation UUID and validated employee/shift policy |
| Attachment/document | Separate resumable upload queue; transactional record can sync before optional file when allowed |
| Delete | Require `base_server_version`; reject deletion of a newer record and show conflict |

### Data retention and tenant isolation

- Scope encrypted local data by both user and tenant, not tenant alone.
- Close the active database, cancel queries, clear in-memory state, and stop background work before signing out or changing account.
- Decide explicitly whether logout purges everything or securely retains unsynced work behind reauthentication. Default recommendation: block logout with unsynced work unless the user confirms secure retention or discard.
- A revoked device or membership must lose access on the next online check; highly sensitive cached payroll/admin data should have a short revalidation window.
- Purge cached files and reports according to a documented retention policy.

---

## 8. Target technical architecture

### Technology decision

Continue with Expo SDK 57, React Native, TypeScript, Expo Router, Expo SQLite with SQLCipher, SecureStore, TanStack Query, Zustand for limited app state, Axios, React Hook Form, Zod, and FlashList. Use local Android Studio/Gradle builds for routine development; use EAS Build/Submit/Update only when explicitly approved and configured correctly.

Do not introduce Realm or WatermelonDB. Ballie already owns a Laravel sync protocol; a second sync framework would duplicate conflict, identity, and server rules.

### Recommended source structure

```text
src/
  app/
    (public)/
    (protected)/
      (tabs)/
  core/
    api/
    auth/
    capabilities/
    config/
    database/
      migrations/
      schema/
    network/
    security/
    sync/
      adapters/
      policies/
    telemetry/
  design-system/
    components/
    feedback/
    forms/
    theme/
  features/
    dashboard/
    crm/
    products/
    accounting/
    inventory/
    pos/
    banking/
    procurement/
    projects/
    payroll/
    ecommerce/
    reports/
    settings/
    support/
  shared/
    domain/
    formatting/
    validation/
  testing/
```

Each feature owns its API types, domain types, SQLite schema/mappers, repository, use cases, hooks, screens, and tests. Route files compose screens only. Screens never call Axios or raw SQLite directly.

### Data flow

```text
Screen -> use case -> local-first repository -> SQLite domain tables
                                             -> durable outbox
                                                     |
                                               sync engine
                                                     |
                                             Laravel API/service
```

TanStack Query handles online/cached request orchestration where appropriate. SQLite domain tables are the source of truth for offline-enabled features. Zustand stays limited to session, ephemeral UI, and sync state.

### Database direction

The current generic JSON `sync_records` table is useful as a protocol proof but should not power production lists and relational accounting screens. Retain it only as staging/debug data if useful, and introduce versioned, indexed domain tables before feature volume grows.

Recommended table groups:

- Core: app metadata, identities, tenants, capability snapshots, schema versions.
- Sync: cursors, outbox, mutation attempts, dead letters, conflicts, tombstones, sync leases.
- Masters: customers, vendors, products, categories, units, stock locations, ledgers, voucher types.
- Documents: quotations/invoices/vouchers and line items, payments, cached document exports.
- Inventory/POS: stock snapshots, journal entries/lines, registers/sessions, sales/lines/payments.
- Workforce: employee identity link, attendance events, requests, cached payroll summaries.
- Read models: dashboard/report snapshots with generated and expiry timestamps.
- Files: attachment metadata, local URI, checksum, upload state, expiry.

Every migration must be resumable and tested from a fresh install and from each previously released schema.

### Native packages to add only when needed

| Capability | Likely package |
| --- | --- |
| OTA updates | `expo-updates` if OTA strategy is retained |
| Push notifications | `expo-notifications` |
| Barcode/QR scanning | `expo-camera` |
| Document cache/share/print | `expo-file-system`, `expo-sharing`, possibly `expo-print` |
| Attachments | `expo-document-picker`, `expo-image-picker` |
| Dates | `@react-native-community/datetimepicker` |
| Localization | `expo-localization` plus a selected i18n library |
| Feedback | `expo-haptics` |
| Sensitive screen protection | `expo-screen-capture`, after policy review |
| Crash reporting | `@sentry/react-native` or equivalent with strict redaction |

Do not install the full list up front. Add, configure, test, and document a package when its first feature starts.

---

## 9. Backend and API readiness workstream

The API is broad, but route count is not a readiness measure. The following are mandatory before relying on mobile UI restrictions.

### P0 security gates

- [x] Verify a password before global login resolves the user's company.
- [x] Prevent the email-check flow from becoming a company-enumeration endpoint.
- [ ] Add/verify active-tenant, subscription, onboarding, module-access, and fine-grained permission middleware across tenant APIs.
- [ ] Protect Admin user/role/permission APIs with owner/permission rules.
- [ ] Protect accounting, inventory, payroll, POS, projects, e-commerce, reports, and statutory endpoints consistently.
- [ ] Bind attendance self-service to the authenticated user's employee identity; do not accept arbitrary `employee_id` as authority.
- [ ] Fix custom permission API mismatches: `getAllPermissions()`, `hasPermissionTo()`, and `$user->can(...)` must align with Ballie's actual permission model.
- [ ] Ensure sync registry and report manifests respect enabled modules as well as permissions.
- [ ] Restrict tokens to required abilities and validate them per route.
- [ ] Fix the payroll shift route order so `/shifts/assignments` cannot bind as `{shift}`.
- [ ] Add negative authorization tests for ordinary users, disabled modules, expired subscriptions, inactive tenants, and cross-tenant identifiers.

### P0/P1 sync correctness gates

- [ ] Replace timestamp-only pull pagination with an opaque composite cursor such as `(updated_at, id)`.
- [ ] Give tombstones an independent cursor and `has_more`; do not lose deletions beyond the page limit.
- [ ] Emit tombstones or consistent soft-delete records for web-originated deletes, not only mobile-originated deletes.
- [ ] Require `base_server_version` for delete and reject stale deletes.
- [ ] Reject oversized push batches clearly instead of silently truncating after 200 mutations.
- [ ] Define strict public/read and writable field allowlists for every sync entity.
- [ ] Validate conflict ownership, device/user permission, module capability, strategy, and merged payload before resolving.
- [ ] Prevent device UUID registration from silently reassigning another user's device.
- [ ] Increment and enforce sync schema compatibility as the registry evolves.
- [ ] Backfill production sync UUIDs and block unsafe bootstrap if required identities are missing.
- [ ] Add rate limits, payload size limits, structured error codes, and correlation IDs.
- [ ] Add contract tests for pagination boundaries, duplicate delivery, conflicts, deletions, and partial failure.

### Mobile bootstrap contract

Prefer one versioned bootstrap envelope, whether through the existing sync bootstrap or a dedicated mobile endpoint:

```json
{
  "api_version": "v1",
  "minimum_app_version": "0.1.0",
  "sync_schema_version": 2,
  "server_time": "2026-08-05T12:00:00Z",
  "tenant": {},
  "user": {},
  "subscription": {},
  "enabled_modules": [],
  "permissions": [],
  "regional_rules": {},
  "feature_flags": {},
  "sync": {
    "pullable_tables": [],
    "pushable_tables": [],
    "limits": {}
  }
}
```

The exact JSON is an API design task, not a requirement to copy this example literally. The contract must be versioned, documented, fixture-tested in Laravel and TypeScript, and backward-compatible for at least the supported mobile versions.

### New or expanded contracts needed by roadmap

| Contract | Why it is needed |
| --- | --- |
| Environment/health/min-version | Prevent unsupported or preview clients from writing production data |
| Capability bootstrap | Dynamic modules, subscription, permissions, regional rules |
| Dashboard/report snapshot metadata | Offline freshness and cache expiry |
| Normalized errors | Stable UI actions for validation, auth, permission, conflict, and retry states |
| Attachment upload queue | Images, project files, support attachments, receipts |
| Push token/preferences | Operational notifications and opt-outs |
| Attendance identity and offline event sync | Safe employee self-service |
| Physical count sync | Offline count capture and online approval |
| Payment command | Append-only, idempotent receipt/payment capture |
| Procurement lifecycle | Approve/send/receive/status transitions currently missing from API |
| Support/subscription APIs | Native support/status views planned after core |
| Authenticated web handoff | Safe deep links for web-first workflows without exposing credentials |

---

## 10. Delivery roadmap

### Planning assumptions

- Estimates are planning ranges, not commitments.
- Baseline assumes two mobile engineers, one shared Laravel engineer, part-time design/product, and QA support.
- A solo implementation should use the same sequence but expect a longer calendar.
- Two-week sprints are recommended; security/backend work can run in parallel with approved design-system work.
- No phase exits on screenshots alone. Each exit gate must pass on physical Android and iOS devices when native behaviour is involved.

### Release train

| Milestone | Product result | Indicative range |
| --- | --- | --- |
| Foundation `0.1` | Scaffold, secure storage, encrypted DB, sync proof, preview APK | Completed |
| Platform alpha `0.2` | Hardened auth, environments, capabilities, domain DB, reliable sync | 4–6 weeks after approval |
| Operations alpha `0.3` | Customers/vendors/products and inventory reference data | +3–4 weeks |
| Sales beta `0.4` | Quotations/invoices and document sync | +3–4 weeks |
| POS beta `0.5` | Offline sale, stock/accounting integrity, receipts | +3–4 weeks |
| Release candidate `0.9` | Attendance, notifications, report snapshots, hardening | +3–4 weeks |
| Production `1.0` | Android/iOS store-ready daily-operations companion | +2–3 weeks |
| Expansion `1.1` | Banking, procurement, projects, e-commerce operations | 8–12 weeks after 1.0 |
| Expansion `1.2` | Payroll companion, deeper reports, tax/audit/admin/support | 8–14 weeks after 1.1 |

The 1.0 range is roughly 18–25 weeks under the stated staffing assumption. Re-estimate after Phase 0 because API security and sync-contract changes are on the critical path.

### Phase 0 — Product contract and backend safety

**Goal:** make scope, authorization, and sync trustworthy before adding feature volume.

Product/design:

- [x] Approve this parity matrix and identify 1.0 must-have versus post-1.0 items. Approved by Product on 5 August 2026.
- [ ] Freeze four-tab navigation, quick-action model, terminology, design tokens, and supported phone widths.
- [ ] Define every 1.0 action's permission, module, subscription, online/offline level, conflict policy, and web equivalent.
- [ ] Prototype Home, list/detail, create-document, POS, and sync-recovery patterns.

Backend:

- [ ] Complete all P0 security gates.
- [ ] Complete composite cursor, tombstone, stale-delete, strict-field, and batch-limit fixes.
- [ ] Publish versioned bootstrap and error contracts.
- [ ] Create shared amount/tax/discount/rounding/timezone fixtures.
- [ ] Add API contract and negative authorization tests.

Mobile/platform:

- [ ] Define development, staging, and production API environments and EAS channels.
- [ ] Ensure preview builds cannot silently default to production.
- [ ] Record architecture decisions for tenant DB isolation, logout with pending work, web handoff, and OTA migrations.

**Exit gate:** every 1.0 screen has an API owner, permission, module dependency, offline class, error contract, acceptance test, and approved design pattern; P0 API tests pass.

### Phase 1 — Foundation hardening (`0.2`)

**Goal:** turn the scaffold into a safe, observable, cross-platform product base.

- [ ] Replace Expo placeholder icon/splash assets with final Ballie branding.
- [ ] Build the design-system primitives: typography, spacing, colours, buttons, fields, cards, list rows, chips, sheets, dialogs, skeletons, empty/error/offline states.
- [ ] Add a single protected route guard and recoverable startup/database/auth failure screen.
- [ ] Handle 401/403/409/422/426/429/5xx responses consistently.
- [ ] Integrate server logout, token/session expiry, background-task unregistering, and safe account changes.
- [ ] Add optional biometric app lock and reauthentication for sensitive actions.
- [ ] Isolate encrypted databases and caches per user + tenant.
- [ ] Introduce ordered schema migrations and relational domain repositories.
- [ ] Complete reconnect, foreground, manual, and background sync triggers.
- [ ] Add sync lease, batch loops, exponential backoff with jitter, maximum attempts, pruning, dead letters, and conflict UI.
- [ ] Choose one network source; use NetInfo if reconnect listeners are required and remove unused duplication.
- [ ] Add error boundary, redacted structured logging, crash reporting, and a user-viewable sync diagnostics page.
- [ ] Configure OTA updates fully with `expo-updates` or remove inactive update settings until ready.
- [ ] Create the first iOS development/TestFlight build and verify SQLCipher/background/auth behaviours.
- [ ] Establish CI quality gates.

**Exit gate:** destructive offline/reconnect/force-close/token-expiry/tenant-switch tests pass on both platforms; no preview build can write production by accident.

### Phase 2 — Shared master data (`0.3`)

**Goal:** build the local data layer used by sales, inventory, POS, procurement, and accounting.

- [ ] Capability-driven Dashboard/Accounting/CRM/More navigation.
- [ ] Company, currency, timezone, financial year, tax, and rounding cache.
- [ ] Customers and vendors: list, local search, filters, detail, create/edit, validation, sync state.
- [ ] Products/services: list, local search, barcode field, price, tax/category/unit, images as deferred queue, stock snapshot.
- [ ] Categories and units: permitted create/edit.
- [ ] Stock locations, ledgers, account groups, voucher types, payment methods, cash registers/sessions as reference data.
- [ ] FlashList/indexed queries and realistic 10k–50k bootstrap tests.
- [ ] Module/permission changes immediately update navigation and actions.

**Exit gate:** master data remains correct after kill/restart, duplicate pull/push, tied cursor timestamps, deletion, conflict, and tenant switching.

### Phase 3 — Sales, receivables, and documents (`0.4`)

**Goal:** deliver a complete offline-to-server sales-document journey.

- [ ] Quotation list, filters, detail, create/edit local draft, submit/sync, and conversion request.
- [ ] Invoice list, overdue filter, detail, create local draft, taxes/discounts, submit/sync.
- [ ] Provisional offline reference distinct from the canonical server number.
- [ ] Shared calculation fixtures with exact Laravel parity.
- [ ] Business and sync state machines with clear recovery.
- [ ] Customer balance/statement cached view.
- [ ] Server-generated invoice PDF request, cache, view, share, and expiry.
- [ ] Email/share actions with online requirements shown before submission.
- [ ] Online record-payment flow for 1.0; build append-only offline payment only after its contract passes review.
- [ ] Accounting masters/ledgers cached where needed for validation and detail.

**Exit gate:** create an invoice in airplane mode, force-close, reopen, edit, reconnect once, receive exactly one server invoice with correct totals/number/stock/accounting effects, then view and share its final PDF.

### Phase 4 — Inventory workflows

**Goal:** support stock work at the physical location while preserving server authority.

- [ ] Inventory overview and stock by product/location.
- [ ] Product movement/BIN-style history with freshness.
- [ ] Low-stock states and filters.
- [ ] Stock journal offline drafts for supported adjustment, transfer, consumption, and production actions.
- [ ] Physical count session, scan/search, quantity entry, notes, restart recovery, and queued submission.
- [ ] Online supervisor review/posting/approval.
- [ ] Define concurrent count, changed stock, negative stock, and location conflict behaviour.

**Exit gate:** a large count can be captured offline across restarts, synced without lost lines, and reviewed on web before stock is changed.

### Phase 5 — POS (`0.5`)

**Goal:** complete reliable daily selling under intermittent connectivity.

- [ ] Open/select register session online with user ownership and current reference-data validation.
- [ ] Barcode scanning and fast local product/customer search.
- [ ] Cart quantities, discounts, taxes, notes, and stock visibility.
- [ ] Cash/card/transfer/split payment capture under backend rules.
- [ ] Append-only offline sale mutation with idempotent server service.
- [ ] Local provisional receipt and final synced receipt/PDF share/print strategy.
- [ ] Session recovery after force-close; pending sale reconciliation before closing.
- [ ] Clear overselling, price-change, stale-session, revoked-user, and stock-conflict handling.
- [ ] Refund/void remain online/deferred until a separate compensating-command contract exists.

**Exit gate:** repeated retries and app restarts produce one sale, one set of payments, one stock movement, and one accounting result; cashier can reconcile exceptions before closing the session.

### Phase 6 — Workforce, reports, notifications, and completion (`0.9`)

**Goal:** finish the promised daily companion scope and prepare beta.

- [ ] Secure user-to-employee identity binding.
- [ ] Attendance clock-in/out and QR flow with permission, shift, device-time, duplicate, and offline policies.
- [ ] Cached employee/payroll summary or payslip view for authorised users.
- [ ] Dashboard and report snapshots with generated/expiry timestamps.
- [ ] Push token registration and notification preferences.
- [ ] Initial alerts: payment/order events, due invoices, low stock, sync failures, and authorised approvals.
- [ ] Essential profile/company preferences, device/session information, support entry, privacy, and help.
- [ ] Safe authenticated web handoff for web-first workflows.
- [ ] Update public mobile documentation so it no longer claims unshipped functionality or obsolete business-URL login.

**Exit gate:** the entire 1.0 journey matrix passes; notifications deep-link only to authorised screens; attendance cannot be recorded for an arbitrary employee.

### Phase 7 — Beta, compliance, and store release (`1.0`)

**Goal:** ship a supportable production application, not only a successful build.

- [ ] Accessibility audit and fixes.
- [ ] Low-end Android and current iPhone performance profiling.
- [ ] Large-tenant bootstrap, migration, poor-network, battery, memory, storage, and recovery testing.
- [ ] Privacy inventory, consent, retention, account deletion, Android Data Safety, and Apple privacy labels.
- [ ] Review iOS `usesNonExemptEncryption` declaration because SQLCipher is embedded.
- [ ] Review every requested native permission and remove unused permissions.
- [ ] Final icon, splash, store screenshots, descriptions, support URL, privacy URL, and release notes.
- [ ] Android production AAB with Play App Signing; do not upload the universal preview APK.
- [ ] iOS archive/TestFlight, App Store signing, Apple sign-in compliance if social login remains.
- [ ] Internal team beta, named SME pilot group, closed beta, staged rollout, monitoring, and rollback plan.
- [ ] Production environment/channel verification and backup of store signing/recovery access.
- [ ] Support playbook for login, sync conflict, lost device, duplicate concern, and data recovery.

**Exit gate:** product, engineering, QA, security, and support sign off; staged 1.0 rollout meets crash, ANR, sync, and data-integrity thresholds.

### Phase 8 — Operational breadth (`1.1`)

- Banking accounts and transaction views; reconciliation remains online.
- Procurement PO list/detail/draft followed by complete approve/send/receive API lifecycle.
- Project list/tasks/milestones, field notes, attachments, time/cost/expense drafts.
- E-commerce order alerts, detail, fulfilment changes, and operational analytics.
- CRM activities, reminders, richer statements and payment reporting.
- Expenses/vouchers, day book, ledgers, and voucher register based on completed contracts.

Every new offline mutation repeats the Phase 0 classification and contract process.

### Phase 9 — Management and statutory breadth (`1.2+`)

- Payroll employee/manager companion, leave/overtime/advance workflows and approvals.
- Payroll processing remains server-authoritative and online; mobile focuses on review/approval if safe.
- Deeper financial, sales, purchase, inventory, CRM, and payroll reports.
- Tax status and preparation; statutory submission remains online/web until independently reviewed.
- Audit browsing and export.
- Support ticket API and attachment/diagnostics workflow.
- Subscription status/renewal handoff.
- Secure admin overview; role/module mutations only after full authorization coverage.
- Selected company/e-commerce settings; payment gateway, payout, backup/restore remain web-first.

---

## 11. Quality strategy

### Required test layers

| Layer | Required coverage |
| --- | --- |
| Domain unit | Amounts, tax, rounding, dates/timezones, statuses, permissions, validation, conflict policies |
| Repository | Mapping, queries, indexes, transactions, local writes, outbox atomicity, deletes |
| Database migration | Fresh install and upgrade from every released schema; interruption/retry safety |
| Laravel/API contract | Request/response schemas, auth, module/permission negatives, idempotency, business errors |
| Sync integration | Duplicates, timeouts, out-of-order records, tied cursors, deletions, partial batches, conflicts, token expiry |
| Component | Forms, loading/empty/error/offline states, keyboard, accessibility labels, dynamic type |
| E2E | Login, company bootstrap, offline customer/product, invoice, POS, attendance, reconnect, conflict, logout, app lock |
| Native device | SQLCipher, biometric, background task, push, camera, files/share/print on real Android/iOS |
| Performance | Startup, list scrolling, SQLite queries, memory, large bootstrap, sync duration, package size |

Use Maestro for primary cross-platform journeys unless a spike proves another E2E tool is more reliable for this Expo version.

### Mandatory offline scenario suite

- Fresh install and first online login.
- Initial bootstrap interrupted and resumed.
- Airplane-mode launch after prior authentication.
- Create/edit 100 queued records, force-close, restart, and reconnect.
- Two devices edit the same master record.
- Duplicate mutation delivery and duplicate server response.
- Pull records with identical `updated_at` values across page boundaries.
- More tombstones than one pull page.
- Token expiry during push and during pull.
- Permission, module, subscription, or tenant state changes while offline.
- Sign out or change account with pending work.
- App update with pending work and a database migration.
- Clock skew and timezone/DST-sensitive records.
- Crash after local commit but before network request.
- Crash after server commit but before local acknowledgement.
- Attachment succeeds/fails independently of its parent record.
- Low storage, corrupted cache, and recoverable database/bootstrap failure.

### CI gates

Every pull request should run:

```bash
npm ci
npm run format:check
npm run typecheck
npx expo lint --max-warnings=0
npm test -- --runInBand
npx expo-doctor
```

Add Laravel/mobile contract tests and database migration tests as soon as their harness exists. Release candidates additionally require Android internal and iOS TestFlight device smoke tests.

### Definition of done for a feature

A feature is done only when:

- Product behaviour and non-goals are documented.
- Loading, empty, validation, permission, offline, pending, failed, conflict, and success states are designed.
- Backend permissions/modules/subscription are enforced and negatively tested.
- Local schema, migration, repository, sync policy, and cleanup are implemented when applicable.
- Amount/time/currency rules match shared server fixtures.
- Unit, contract, component, E2E, and relevant native tests pass.
- Accessibility and performance budgets pass on representative devices.
- Telemetry is useful and redacts financial data, credentials, tokens, and unnecessary PII.
- Help/release documentation is updated.
- The feature has been verified in staging and cannot silently target the wrong environment.

---

## 12. Security, privacy, and financial integrity

- Store access/refresh tokens and DB keys only in platform secure storage.
- Encrypt local databases with SQLCipher and verify encryption in native builds.
- Do not persist passwords. A login resolves exactly one company; ambiguous legacy duplicate-company accounts fail safely for support resolution.
- Use least-privilege token abilities, server permissions, module gates, tenant scope, and record-level ownership.
- Treat client permissions as presentation hints only.
- Redact tokens, passwords, financial line details, payroll values, bank data, and unnecessary PII from logs/crash reports.
- Validate deep links, downloaded filenames, MIME types, checksums, and file expiry.
- Use TLS everywhere; assess certificate pinning only with a workable rotation/recovery strategy.
- Support remote session/device revocation and secure cached-data removal.
- Require reauthentication for especially sensitive actions.
- Keep posted accounting, payroll finalisation, reconciliation completion, tax submission, payout/gateway change, subscription change, and backup/restore server-authoritative.
- Maintain audit correlation from mobile mutation UUID through domain document and resulting ledger/stock records.
- Perform a focused security review before closed beta and again before enabling any new high-risk offline mutation.

---

## 13. Observability and support

Track product reliability without collecting unnecessary business data:

- App version/runtime, platform/device class, environment, tenant/user pseudonymous IDs.
- Startup and bootstrap duration.
- Pull/push counts, bytes, duration, retries, conflicts, dead letters, cursor/schema versions.
- API error class and correlation ID, never secrets or raw financial payloads.
- Crash/ANR and screen-level performance.
- Feature completion funnels using privacy-safe event names.

Provide a diagnostics page with:

- Environment and app/runtime version.
- Active tenant and anonymised account identifier.
- Last successful sync per domain.
- Pending/failed/conflict counts.
- Database/schema and server sync versions.
- Network state and last API correlation ID.
- A redacted support bundle the user explicitly chooses to share.

Alerts should cover elevated auth failures, sync failure/conflict rate, duplicate-protection events, crash/ANR regression, incompatible schema/version, and notification delivery failure.

---

## 14. Environment, release, and store strategy

### Required environments

| Environment | Data | EAS channel/profile | Distribution |
| --- | --- | --- | --- |
| Development | Local/dev API and disposable data | `development` | Developer device/client |
| Staging / preview | Staging API and representative seeded data | `preview` / `staging` | Internal APK and TestFlight/internal iOS |
| Production | Production API only | `production` | Play Store AAB and App Store archive |

Builds must display the non-production environment clearly. A missing environment value should fail the build or app startup safely; it must never fall back to production.

### OTA policy

- Separate update channels by environment.
- OTA only JavaScript/assets compatible with the current native runtime fingerprint.
- Test database migrations and rollback/recovery before rollout.
- Do not OTA a change that depends on a missing native module.
- Roll out gradually and retain a known-good update for recovery.

### Store checklist

- [ ] Production Ballie icons, adaptive icon, splash, and store artwork.
- [ ] Privacy policy, terms, support URL, and account/data deletion instructions.
- [ ] Android Data Safety and Apple privacy declarations match real SDK behaviour.
- [ ] Encryption/export declaration reviewed for SQLCipher and HTTPS.
- [ ] Only used permissions appear in manifests and explanations.
- [ ] Production AAB uses Play App Signing and secure recovery ownership.
- [ ] iOS certificates/profiles/App Store Connect roles are owned by Ballie, not one developer.
- [ ] Push credentials, domains, email links, and deep links work in production.
- [ ] Accessibility labels and screenshots reflect current UI.
- [ ] Test accounts and review notes are prepared without exposing real customer data.
- [ ] Staged rollout, kill switches/feature flags, monitoring, rollback, and support coverage are ready.

---

## 15. Engineering workflow

### Repository coordination

- Treat `ballie` and `ballie_mobile` as one product workspace but retain separate Git histories.
- Link each mobile story to its Laravel contract change and shared fixture version.
- Keep API changes backward-compatible while supported app versions are in the field.
- Version database schema, sync schema, API contract, and app release independently and visibly.
- Add architecture decision records for choices that affect security, persistence, sync, or store delivery.

### Pull request checklist

- Scope and acceptance criteria linked.
- Module/permission/subscription requirements stated.
- Online/offline/conflict behaviour stated.
- API/schema changes and migration/backfill included.
- Tests added at the correct layers.
- Screens verified on small Android and iPhone sizes.
- No secrets, production fallback, sensitive logs, or unrelated changes.
- Documentation and rollout/rollback notes updated.

### Backlog item template

```markdown
## [Feature] User outcome

- User/role:
- Module and permissions:
- Business rules:
- Online/offline level:
- Cached data and retention:
- Local mutation and idempotency:
- Conflict policy:
- API owner/endpoint/version:
- Loading/empty/error/permission/sync states:
- Accessibility notes:
- Telemetry and redaction:
- Test fixtures and acceptance tests:
- Rollout/feature flag:
- Web fallback or explicit non-goal:
```

---

## 16. Risk register

| Risk | Impact | Mitigation / gate |
| --- | --- | --- |
| Inconsistent API authorization | Cross-role or disabled-module data/action exposure | P0 middleware/controller policy audit and negative tests |
| Timestamp-only sync cursor | Silent skipped records | Composite opaque cursor and boundary tests before feature scale |
| Missing web-delete tombstones | Stale/off-limits mobile records remain | Unified deletion contract and independent tombstone pagination |
| Generic JSON local storage | Slow/fragile relational workflows | Versioned indexed domain tables and repositories in Phase 1 |
| Cross-tenant/user cached data | Privacy breach | User+tenant isolation, lifecycle cleanup, revocation policy |
| Financial calculation drift | Incorrect totals/accounting | Shared Laravel/mobile fixtures; server final authority |
| Duplicate/off-order mutations | Duplicate documents, payments, stock | UUID/idempotency, append-only commands, retry/crash tests |
| Unsafe attendance identity | Staff can clock another employee | Backend identity binding and policy tests before release |
| Thin/stale documentation | False parity assumptions | Verify controllers/web screens; update docs at each slice |
| Preview points to production | Test changes real customer data | Required environment configuration and staging backend |
| iOS background limits | Delayed sync | Foreground/reconnect/manual correctness; background is best effort |
| Dynamic entitlements change | Hidden/disabled modules still cached/actionable | Capability refresh, server gate, cache/data revocation rules |
| Scope expansion to all web screens | Slow delivery and weak UX | 1.0 journey definition and explicit post-1.0 matrix |
| App-store compliance late | Release delay | Run privacy, encryption, permission, and account-deletion work during beta |

---

## 17. Current audit findings to track

These findings are part of the plan until fixed or disproven with tests:

- [x] Global auth validates credentials and resolves one company without a company picker; ambiguous legacy duplicates fail without revealing company details.
- [ ] Tenant API consistently enforces active tenant, subscription, module, and permissions.
- [ ] Admin API is not available to an ordinary authenticated tenant user.
- [ ] Attendance is bound to the authenticated employee.
- [ ] Sync bootstrap returns the user's real permissions.
- [ ] Report manifests do not fail open.
- [ ] Invoice/document permission checks use Ballie's real permission system.
- [ ] Payroll shift assignments route resolves correctly.
- [ ] Pull cursor cannot skip equal timestamps.
- [ ] Tombstone pagination cannot lose deletes.
- [ ] Web-originated deletes reach mobile.
- [ ] Stale delete is rejected.
- [ ] Conflict resolution validates user/device/table/payload authority.
- [ ] Push batch overflow is reported, not silently truncated.
- [ ] Every sync table has strict read/write field allowlists.
- [ ] Existing data has required sync UUIDs before rollout.
- [ ] Preview/staging builds never default to the production API.
- [ ] Local data is user+tenant isolated.
- [ ] Protected routes cannot flash before auth hydration.
- [ ] A real iOS native build passes SQLCipher/auth/background smoke tests.
- [ ] Public mobile documentation matches what is actually released.

---

## 18. Immediate next actions

Execute these in order:

1. Review and approve the 1.0 scope and navigation recommendation in this document.
2. Create a tracked Phase 0 backend hardening branch/workstream with the security and sync gates above.
3. Create real development and staging API/EAS environments; stop preview builds from defaulting to production.
4. Freeze the design system and five representative flows: Home, searchable list/detail, document creation, POS, and sync recovery.
5. Version the capability/bootstrap and normalized error contracts; generate shared Laravel/TypeScript fixtures.
6. Introduce user+tenant-isolated relational SQLite schemas and production-grade migrations.
7. Prove the first vertical slice with offline customer and product create/edit, including conflict and deletion tests.
8. Create the first iOS development build before feature volume grows.
9. Proceed to invoices, inventory, POS, and attendance only when their specific exit gates pass.
10. Keep this file current at every milestone and update `docs/mobile-app` when behaviour ships.

---

## 19. Source references

Product and workflow references reviewed for this roadmap:

- Ballie documentation home: <https://doc.ballie.co>
- Accounting: <https://doc.ballie.co/accounting/>
- Inventory: <https://doc.ballie.co/inventory/>
- CRM: <https://doc.ballie.co/crm/>
- POS: <https://doc.ballie.co/pos/>
- Payroll: <https://doc.ballie.co/payroll/>
- Banking: <https://doc.ballie.co/banking/>
- Projects: <https://doc.ballie.co/projects/>
- E-commerce: <https://doc.ballie.co/ecommerce/>
- Procurement: <https://doc.ballie.co/procurement/>
- Reports: <https://doc.ballie.co/reports/>
- Settings: <https://doc.ballie.co/settings/>
- Local documentation and screenshots: `C:\laragon\www\ballie\docs`
- Laravel API and mobile sync implementation: `C:\laragon\www\ballie\routes\api`, `app\Http\Controllers\Api`, `app\Services\MobileSync`, and `config\mobile_sync.php`
- Current mobile scaffold: `C:\laragon\www\ballie_mobile\src`, `package.json`, `app.json`, and `eas.json`

Where documentation and implementation differ, tested backend behaviour and an approved product decision take precedence. The discrepancy must then be corrected in the documentation.

---

## 20. Approval record

| Decision | Owner | Date | Status / notes |
| --- | --- | --- | --- |
| Approve 1.0 journey scope | Product | 5 August 2026 | Approved |
| Operational branding policy | Product | 5 August 2026 | Ballie logo only on splash/login; tenant identity after authentication |
| EAS build submission policy | Product | 5 August 2026 | Explicit product approval required for every cloud build |
| Local Android build policy | Product + Engineering | 5 August 2026 | Android Studio/SDK and Gradle are the default development build path |
| Approve navigation/design system | Product + Design |  | Concept pack V1 generated 5 August 2026; awaiting approval |
| Approve offline conflict policies | Product + Backend + Mobile |  | Pending |
| Approve tenant/user cache retention | Security + Product |  | Pending |
| Approve release environments/channels | Engineering |  | Pending |
| Approve beta pilot group | Product + Support |  | Pending |
| Approve production release | Product + Engineering + QA + Security + Support |  | Pending |
