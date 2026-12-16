# Screen Map, Customers (List)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `customers` |
| `display_name` | Customers (List) |
| `surfaces` | android, web |
| `route_android` | `customers` → `CustomerListScreen` (CustomerScreens.kt 217–365) |
| `route_web` | `/customers` → `Customers` (Customers.jsx, 259 lines) |
| `primary_actors` | office, owner |
| `purpose` | Find a customer and act on them: search, filter, open a customer, add a new one, or import a batch. The list is the entry point to Customer Detail. (Bulk delete removed — customers are permanent, P2.1l.) |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#18 (tested on web; Android not tested yet (emulator sign-in pending)), QA#24 (web build OK, not click-tested yet), QA#34 (not tested: needs a save on staging). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Android list loads one page only (QA#74); W Member badge never shows (QA#112); W form drops type and extra phones/emails (QA#34); W '+' not permission-gated (QA#117); phone format inconsistent (QA#18). Prior: 2026-07-07 · P2.21: Android selection-mode + delete plumbing excised at the source (VM/UI/repo/ApiService) — customers are permanent; plain tap-to-open. Prior: P2.1l Part A: customer bulk-delete/selection removed (customers permanent). Prior: 2026-05-31 · Stage-1 read-only audit · commit: 9366abe |

### load_sequence
`GET /customers?page&limit=50&search?&type?` → `{customers}`. Web paginates explicitly (page state + "Load more"); Android `vm.load(search)` with pull-to-refresh and an `ON_RESUME` reload.

### entry_points
- Both: bottom-nav "Customers" tab. Also reached from places that link to `/customers/:id` (the list itself is the tab root).

---

## ACTIONS

---

### `customers.search`
- **label:** Search box
- **section:** filters
- **actors:** office, owner
- **purpose:** Find customers by name/phone/email. A full name works in any order and case ("John Smith", "smith john"): each typed word must match some field (first, last, email, phone, phone2, address, contact name, location nickname or address). Backend bdc4031, 2026-12-16; same for every customer search on both apps (Customers list, Select Customer, estimate and job customer search). VERIFIED live: web Customers page "srcprobe test" and Select Customer "TEST SrcProbe" found TEST SrcProbe; Android Customers "srcprobe test" found it (before: nothing).
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /customers?search=` (web debounced 300 ms; Android live `vm.load`)
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Filtered list.
- **failure_modes:** none.
- **parity:** MATCH, both filter via the `search` query param.
- **status:** OK
- **status_note:** n/a
### `customers.type-filter`
- **label:** All / Residential / Commercial chips
- **section:** filters
- **actors:** office, owner
- **purpose:** Filter the list by customer type.
- **visibility:** web only.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /customers?type=residential|commercial`
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Filtered list.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android shows a type badge per row but has no type filter (search only).
- **status:** OK
- **status_note:** n/a
### `customers.refresh`
- **label:** Refresh
- **section:** header
- **actors:** office, owner
- **purpose:** Reload the list.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** re-issues `GET /customers`
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Fresh list.
- **failure_modes:** none.
- **parity:** PARTIAL, web has a Refresh button; Android uses pull-to-refresh + an `ON_RESUME` reload.
- **status:** OK
- **status_note:** n/a
### `customers.pagination`
- **label:** Load more / scroll
- **section:** list footer
- **actors:** office, owner
- **purpose:** Page through results beyond the first 50.
- **visibility:** web: a "Load more customers..." button when a full page (50) returned. Android: scroll list.
- **precondition:** more results exist.
- **confirm:** n/a
- **route_chain:** `GET /customers?page=N&limit=50`
- **request_body:** n/a
- **side_effects:** appends to the list.
- **end_state:** More rows.
- **failure_modes:** none observed.
- **parity:** DIVERGENT, web is explicit page-increment "Load more"; Android's pagination behavior inside `vm.load` is **UNVERIFIED** (no visible load-more control).
- **status:** PARTIAL
- **status_note:** n/a
- **qa_2026-12-04:** QA#74 OPEN. The UNVERIFIED point is now settled: Android `CustomerViewModel.load` calls `repo.getCustomers(search, type)` once and keeps that page only (CustomerScreens.kt:89-99). No page param, no load-more, so the Android list stops at 50 (production has about 700). Web Load-more works (Customers.jsx:44,185-193). Std: W.

### `customers.customer-open`
- **label:** Customer row/card
- **section:** list
- **actors:** office, owner
- **purpose:** Open a customer's detail.
- **visibility:** always (P2.21: no selection mode anymore).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/customers/:id`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Customer Detail.
- **failure_modes:** none.
- **parity:** MATCH, both platforms open Customer Detail on a plain tap. (P2.21: Android long-press multi-select removed at the source — VM selection state, checkbox, and `deleteCustomer`/`deleteSelectedCustomers` plumbing all excised; `repo.deleteCustomer` + `ApiService` DELETE gone.)
- **status:** OK
- **status_note:** Rows show Member / Returning badges (web) and a type/Member badge (Android).
- **qa_2026-12-04:** spot-check: tap-to-open still OK on both. Row badges are wrong on web, see `customers.qa112-member-badge`.

### `customers.new-customer`
- **label:** + New (FAB / Add)
- **section:** fab / header
- **actors:** office, owner
- **purpose:** Create a new customer.
- **visibility:** always (FAB + header icon; web empty-state also has "Add Customer").
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/customers/new` → `POST /customers` (on save in the form)
- **request_body:** (form), not built on this screen
- **side_effects:** `navigate`
- **end_state:** New Customer form.
- **failure_modes:** none.
- **parity:** MATCH, both have a FAB/header "New".
- **status:** BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#34 fixed in code 2026-12-04 (not yet deployed): web customer form sends type; extra phones/emails saved as contacts; not tested: needs a save on staging. n/a
- **qa_2026-12-04:** QA#34 OPEN (Verified): the shared web form (CustomerForm.jsx:110-113) sends `customer_type`/`extra_phones`/`extra_emails`, but `customersApi.create` maps `type: data.type` (undefined) and drops the extras (api.js:301-315). B POST reads `type` and has no extra_* fields (customers.js:175-200). So a web-created Commercial customer saves as residential and extra phones/emails are lost. Std: A (`CustomerScreens.kt`, type chips + extra contacts). QA#117 OPEN: the web FAB (Customers.jsx:198-203) is not permission-gated (only the empty-state button checks `can('customers','edit_self')`, :137); web requires phone or email (CustomerForm.jsx:96), Android only a name, B only first_name (customers.js:177).

### `customers.import`
- **label:** Import
- **section:** header
- **actors:** office, owner
- **purpose:** Bulk-import customers from a file.
- **visibility:** always (header icon/button).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/import?type=customers` → Import wizard (`POST /import/preview` / `/import/execute`)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Import wizard.
- **failure_modes:** none.
- **parity:** MATCH, both link to the customers import wizard.
- **status:** OK
- **status_note:** n/a
### `customers.bulk-delete` — REMOVED (P2.1l Part A: customers are permanent)
- **label:** ~~Select → Delete Selected~~ — removed
- **section:** selection mode
- **purpose:** Bulk delete is gone. Web: the "Select" button + selection toolbar + row checkboxes are removed. Android: long-press multi-select + the selection-mode trash action are removed (long-press no longer enters selection mode). Selection mode existed ONLY to delete, so the whole feature is retired.
- **visibility:** none. Tapping a customer row opens Customer Detail on both platforms.
- **route_chain:** `DELETE /customers/:id` → **403** backstop; no UI caller.
- **status:** OK · **status_note:** customers are permanent (P2.1l).
- **failure_modes:** none observed (web swallows individual failures in the loop).
- **parity:** MATCH, both bulk-delete via repeated `DELETE /customers/:id`.
- **status:** OK
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#24 fixed in code 2026-12-04 (not yet deployed): dead customersApi.delete removed from web api.js; web build OK, not click-tested yet. n/a
- **qa_2026-12-04:** spot-check: still removed. No delete control on the list. The leftover web `customersApi.delete` wrapper is tracked on customer-detail as QA#24.

### `customers.qa112-member-badge`
- **label:** Member badge on list rows (QA#112)
- **section:** list
- **actors:** office, owner
- **purpose:** Show which customers have an active membership.
- **visibility:** per row.
- **route_chain:** `GET /customers` returns `has_active_membership` (customers.js:79)
- **side_effects:** none (display).
- **end_state:** web never shows the Member badge.
- **failure_modes:** web reads `has_membership || membership_id || active_membership` (Customers.jsx:150), none of which B sends. Android reads `has_active_membership` (CustomerScreens.kt:291) and shows it.
- **parity:** DIVERGENT. Std: A.
- **status:** PARTIAL
- **status_note:** QA#112 OPEN (2026-12-04).

### `customers.qa18-phone-format`
- **label:** Phone number display format (QA#18)
- **section:** list
- **actors:** office, owner
- **purpose:** Show phone numbers in one consistent format.
- **visibility:** per row (and across screens).
- **route_chain:** none (display)
- **side_effects:** none.
- **end_state:** numbers show however they were typed/imported.
- **failure_modes:** web prints `c.phone` raw (Customers.jsx:173); there is no shared formatter, so the same number looks different across lists and platforms.
- **parity:** DIVERGENT on both.
- **status:** OK (QA#18 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#18 fixed in code 2026-12-04 (not yet deployed): phone numbers formatted on both apps (display only); tested on web; Android not tested yet (emulator sign-in pending). QA#18 OPEN (earlier-list item, not re-checked line by line on every screen).

---

## SCREEN-LEVEL DRIFT FLAGS

- **Type filter is web-only**, Android shows a type badge per row but offers no residential/commercial filter (search only).
- **Pagination differs**, web has an explicit "Load more" (page++); Android's in-`vm.load` paging is UNVERIFIED (no visible control).
- **Refresh**, web button vs Android pull-to-refresh + `ON_RESUME`.
- **Selection entry differs**, web "Select" button vs Android long-press; both bulk-delete the same way.
- **UNVERIFIED:** Android `CustomerViewModel.load` pagination; the exact `{customers}` response fields used for Member/Returning badges (`job_count`/`has_membership` web vs `has_active_membership` Android).
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#18 (tested on web; Android not tested yet (emulator sign-in pending)), QA#24 (web build OK, not click-tested yet), QA#34 (not tested: needs a save on staging).
- **QA pass 2026-12-04:** Android pagination is no longer UNVERIFIED: it loads one page of 50 and stops (QA#74). The Member/Returning field question is settled: B sends `has_active_membership` + `total_jobs`; web reads `has_membership` (never set, QA#112) and `job_count || total_jobs` (Returning works).
- **QA pass 2026-12-04:** "Selection entry differs" above is history: selection mode and bulk delete are gone on both (P2.1l / P2.21).
- **QA pass 2026-12-04:** web create form loses Commercial type and extra phones/emails (QA#34) and the web '+' is not permission-gated (QA#117).

## 2026-12-11 batch (G2)
- **QA#112 FIXED (web):** Member badge reads has_active_membership. VERIFIED (QA34 shows Member).
- **QA#117 FIXED (web):** the + button shows only with customers edit permission (same as the empty-state button); the form needs only a first name, same as Android and the server.
- **QA#74 FIXED (Android):** Load more pages through customers 50 at a time (page/total from GET /customers), same as web. Not exercised live: staging has 39 customers (one page).
- **QA#34:** VERIFIED earlier (2026-12-05).

## 2026-12-11 batch (G7): Leads (QA#84, no Atlas page of its own)
- **Server:** leads keep company and address (migration 0050); POST /leads/:id/convert copies the address to the new customer.
- **Android (new):** More > Sales > Leads: status filter chips (All, New, Contacted, Qualified, Proposal, Won, Lost), add / edit dialog (name, phone, email, company, address, source, status, value, notes), delete with confirm, Convert (server convert, then the customer opens). VERIFIED: lead created with company/address shows (QA84 Co, (555) 010-8484, $250.00); Convert made customer QA84 Lead with 84 Lead St, lead won, customer screen opened.
- **Web:** Convert to Job calls the server convert first (customer created, lead won), then opens New Job with that customer picked and the lead prefilled. VERIFIED: QA84 Web Lead won, New Job opened with 85 Lead St.
- **Test data on staging:** customers QA84 Lead and QA84 Web Lead (customers are permanent).

## 2026-12-15 David's 112: Business accounts section (staging)
- Filter chips are now **All | Private | Business accounts** (type residential / commercial). Business cards carry a "Business" tag and "Contact: name". Empty state in Business accounts: "No business accounts yet", button "Add Company" (opens `/customers/new?type=commercial`).
- Customer form: type chips read **Private | Company**. Company shows Company Name, Contact Person, Tax ID, address labelled "HQ / Billing Address". Android New/Edit Customer match.
- VERIFIED staging web + Android emulator.
