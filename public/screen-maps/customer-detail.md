# Screen Map, Customer Detail

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `customer-detail` |
| `display_name` | Customer Detail |
| `surfaces` | android, web |
| `route_android` | `customers/{id}` → `CustomerDetailScreen` (CustomerScreens.kt 371–748) |
| `route_web` | `/customers/:id` → `CustomerDetail` (CustomerDetail.jsx, 652 lines) |
| `primary_actors` | office, owner |
| `purpose` | The 360° view of one customer: stats, contact methods (+ add/delete phones/emails), address/navigate, memberships, notes, the customer portal link, and their jobs / estimates / invoices / messages. Both platforms now browse all four: web in four tabs, Android in Details (jobs inline) + Messages + Estimates + Invoices tabs. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#24 (web build OK, not click-tested yet), QA#34 (not tested: needs a save on staging), QA#36 (not tested: needs deploy), QA#37 (not tested on Android yet (emulator sign-in pending)); partly fixed: QA#35 (still open: server fan-out fix pending deploy). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Stat tiles read wrong field names (QA#35); membership rows have no plan name (QA#36); A Add Membership also makes job(s) (QA#37); W cannot pause/cancel (QA#75); form drops type and extra contacts (QA#34); fields cannot be cleared via the form (QA#86); type badge/extra contacts never render, X on primary contacts (QA#113); A job list includes archived (QA#116); A dates are UTC slices (QA#79); leftover W delete wrapper (QA#24, partly fixed). Prior: 2026-07-07 · P2.1l Part A: customer delete/archive removed (permanent) — trash icon + confirm modal gone; DELETE /customers/:id → 403. Prior: 2026-06-07 · Granular permissions Phase 2 Batch 2b: customers own-scope. `GET /customers` list + `/:id` + `/:id/stats` + `/:id/contacts` own-filtered (a `customers=edit_self` technician sees ONLY customers of jobs assigned to them, via an EXISTS-assigned-job check; `full` sees all). POST customer + POST contact = `customers:edit_self` (add); PUT/DELETE + contact mods = `customers:full`. **History tab** (`GET /:id/history`) is the one cross-tech read: `full` → any; else `customers>=view` AND an assigned job for that customer, else 403. Template fix: technician `customers` view→edit_self. Prior: 2026-06-01 Android Estimates+Invoices tabs. |

### load_sequence
**Web:** `GET /customers/:id`, `GET /customers/:id/stats`, `GET /customers/:id/contacts`, `GET /memberships/customer/:id`, `GET /memberships/plans`; per-tab: `GET /jobs?customer_id=`, `GET /estimates?customer_id=`, `GET /invoices?customer_id=`, `GET /sms/customer/:id/messages`. **Android:** `loadCustomer`, `loadContacts`, `loadCustomerJobs`, `loadCustomerMemberships`, `loadPlans` on RESUME; `loadCustomerMessages` on the Messages tab. **Note:** this screen does **not** call `/customers/:id/history`, it uses `/stats` + per-entity `?customer_id=` queries. (`/history` is the Job-Detail history source.)

### entry_points
- Both: Customers list row; Dashboard memberships-due-soon row; anywhere linking `/customers/:id`.

---

## ACTIONS

---

### `customer-detail.back`
- **label:** Back
- **section:** header
- **actors:** office, owner
- **purpose:** Leave the customer.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Previous screen.
- **failure_modes:** none.
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `customer-detail.edit`
- **label:** Edit (pencil)
- **section:** header
- **actors:** office, owner
- **purpose:** Open the customer edit form.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/customers/:id/edit`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Customer edit form.
- **failure_modes:** none.
- **parity:** MATCH
- **status:** BROKEN
- **status_note:** **UPDATE 2026-12-05:** QA#34 VERIFIED on web (create + edit as Commercial with an extra phone and email, no duplicates on re-save) and seen on Android. Follow-up 2026-12-05: extra phones are now formatted like the primary on both apps (web Additional Contacts, Android contact rows); Android membership "Next:" date is formatted (was a raw timestamp); QA#36 VERIFIED on Android. **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#34 fixed in code 2026-12-04 (not yet deployed): web customer form sends type; extra phones/emails saved as contacts; not tested: needs a save on staging. n/a
- **qa_2026-12-04:** QA#34 OPEN (Verified): the edit form posts `customer_type`/`extra_phones`/`extra_emails` (CustomerForm.jsx:110-113) through `customersApi.update` as-is (api.js:318); B PUT only knows `type` (customers.js:242), so a type change and extra phones/emails are silently dropped. Std: A. QA#86 OPEN: the form sends `null` for any blanked field (CustomerForm.jsx:101-111) and B PUT is `COALESCE($n, col)` on every column (customers.js:230-247), so a field can't be cleared from the form. Android has the same COALESCE limit (QA#86 says neither app can clear).

### `customer-detail.add-job`
- **label:** Add Job (+)
- **section:** header
- **actors:** office, owner
- **purpose:** Create a new job pre-linked to this customer.
- **visibility:** always (header) + the Jobs-tab empty-state "Add Job" (web).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/jobs/new` with `state.customer = {id, name}` (web) / `onNewJob` (Android)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** New Job form, customer pre-filled.
- **failure_modes:** none.
- **parity:** MATCH, both create a customer-scoped new job.
- **status:** OK
- **status_note:** n/a
### `customer-detail.delete` — REMOVED (P2.1l Part A: customers are permanent)
- **label:** ~~Delete Customer~~ — removed
- **section:** header
- **purpose:** Customers can NEVER be archived or deleted (they anchor jobs/invoices/estimates/payments/history). The web trash icon + confirm modal and the Android overflow "Delete Customer" + confirm are removed; the customer-list bulk-select delete is gone too (see customers.bulk-delete).
- **visibility:** none — no delete/archive control on either platform.
- **route_chain:** `DELETE /customers/:id` now returns **403** ("Customers are permanent and cannot be deleted or archived.") as a backstop; nothing in the UI calls it.
- **status:** OK · **status_note:** contact (sub-record) add/delete is unaffected; only the CUSTOMER entity is permanent.
- **failure_modes:** none observed.
- **parity:** MATCH
- **status:** OK
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#24 fixed in code 2026-12-04 (not yet deployed): dead customersApi.delete removed from web api.js; web build OK, not click-tested yet. n/a
- **qa_2026-12-04:** spot-check: still removed in the UI. See `customer-detail.qa24-delete-wrapper` for the leftover web API wrapper.

### `customer-detail.stats`
- **label:** Stats cards (Total Jobs / Revenue / Open Estimates / Outstanding)
- **section:** stats
- **actors:** office, owner
- **purpose:** At-a-glance customer value.
- **visibility:** web only, when stats loaded.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /customers/:id/stats`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Stat tiles.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android's CustomerDetail does not load `/customers/:id/stats` (no stats tiles in the read range).
- **status:** PARTIAL (QA#35 partly fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#35 partly fixed in code 2026-12-04 (not yet deployed): web reads the right field names; B stats now use subqueries (no fan-out) plus open_estimates; still open: server fan-out fix pending deploy; tested on web (web half; old server still inflates totals until deploy). n/a
- **qa_2026-12-04:** QA#35 OPEN (Verified): web reads `stats.total_revenue`, `stats.open_estimates`, `stats.outstanding_balance` (CustomerDetail.jsx:234-242). B `/customers/:id/stats` sends `total_spent`, `outstanding`, and no open-estimates count at all (customers.js:152-170). So Revenue and Outstanding always show $0 and Open Estimates always 0. Std: B field names (and B needs an open_estimates count).

### `customer-detail.contacts`
- **label:** Contacts, add/delete phones+emails, call, email
- **section:** contacts
- **actors:** office, owner
- **purpose:** Manage and use the customer's contact methods.
- **visibility:** always.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** add `POST /customers/:id/contacts {type, value, label}`; delete `DELETE /customers/contacts/:contactId`; call `tel:` / email `mailto:` (device intents); navigate address → maps.
- **request_body:** add `{ type, value, label }`
- **side_effects:** inserts/removes a `customer_contacts` row.
- **end_state:** Contact added/removed; dialer/email/maps opened.
- **failure_modes:** none observed.
- **parity:** MATCH, both add/delete phone+email contacts and open tel/mailto/maps. (web extras: paste-multiple splits on `,/;\n` to add several at once.)
- **status:** PARTIAL
- **status_note:** n/a
- **qa_2026-12-04:** QA#113 OPEN: (a) web shows a delete X on every row from `/customers/:id/contacts` (CustomerDetail.jsx:287-296), including primary rows; B deletes only `is_primary = false` (customers.js:320-333), so the X on a primary contact fails with 'Contact not found or is primary'. Android filters `!is_primary` (CustomerScreens.kt:373-374). (b) the header block reads `customer.customer_type` and `customer.extra_phones`/`extra_emails` (CustomerDetail.jsx:251-272), which B never sends, so the type badge and those extra rows never render. Std: A.

### `customer-detail.notes-edit`
- **label:** Notes (editable)
- **section:** notes
- **actors:** office, owner
- **purpose:** Keep free-text notes on the customer.
- **visibility:** web: editable textarea (autosave on blur). Android: notes shown **read-only**.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /customers/:id` with `{ ...customer, notes }` (web, on blur when changed)
- **request_body:** the full customer object + `notes`
- **side_effects:** updates `customers.notes`.
- **end_state:** Notes saved.
- **failure_modes:** none observed.
- **parity:** WEB-ONLY, Android only displays notes; there's no edit on the Android detail screen (edit happens in the Edit form).
- **status:** PARTIAL
- **status_note:** Web sends the whole customer row back on every notes save.
- **qa_2026-12-04:** QA#86 OPEN (part): inline notes send `''` on clear, which COALESCE accepts, so clearing notes inline does work. But it posts the whole customer object `{ ...customer, notes }` (CustomerDetail.jsx:109-112), so every other column is re-sent with whatever the page loaded. The form path (`null`) can't clear any field, see `customer-detail.edit`.

### `customer-detail.memberships`
- **label:** Memberships (+ Add)
- **section:** memberships
- **actors:** office, owner
- **purpose:** View and assign membership plans.
- **visibility:** always (card with "Add").
- **precondition:** plans exist.
- **confirm:** add modal (web).
- **route_chain:** list `GET /memberships/customer/:id` + `GET /memberships/plans`; add `POST /memberships/customer/:id {plan_id, start_date}`
- **request_body:** add `{ plan_id, start_date }`
- **side_effects:** inserts a `customer_memberships` row.
- **end_state:** Membership assigned.
- **failure_modes:** none observed.
- **parity:** MATCH (web verified), Android loads memberships + plans too; its add UI lives lower in the Details list (**add interaction UNVERIFIED** in the read range, but the loads are present).
- **status:** BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#36 fixed in code 2026-12-04 (not yet deployed): B memberships/customer returns plan_name, frequency and price; not tested: needs deploy. QA#37 fixed in code 2026-12-04 (not yet deployed): Android enroll no longer auto-creates jobs; not tested on Android yet (emulator sign-in pending). n/a
- **qa_2026-12-04:** Android add is no longer UNVERIFIED: add dialog at CustomerScreens.kt:643-644, row menu with Schedule Next Job / Pause / Cancel / Remove at :1295-1301. QA#36 OPEN: B `/memberships/customer/:id` returns `plan_template_name` only (memberships.js:85); web reads `m.plan_name` (CustomerDetail.jsx:405) so rows say 'Membership'; Android reads `plan_name`/`plan_price`/`plan_frequency` (CrmRepository.kt:1174-1176) so rows show a blank name and '$0.00 · Monthly'. Fix in B (join the plan fields) and both clients. QA#37 OPEN: Android `addMembership` also creates a 'scheduled' job via `POST /jobs` (dateless when no start date) and a second one when a renewal date is set (MembershipViewModel.kt:93-113); web does not. Std: W/B (`/memberships/:id/create-next-job`). QA#75 OPEN: pause/cancel/remove/schedule-next exist on Android only; web has only Add, so web can't cancel a membership. Std: A.

### `customer-detail.portal`
- **label:** Customer Portal, Copy / Share / Open
- **section:** portal
- **actors:** office, owner
- **purpose:** Share the magic-link portal where the customer can view/approve/pay.
- **visibility:** when `portal_token` exists.
- **precondition:** customer has a `portal_token`.
- **confirm:** n/a
- **route_chain:** builds `{serverRoot}/portal/:token`; Copy (clipboard) / Share (native share) / Open (web only, new tab).
- **request_body:** n/a
- **side_effects:** none (clipboard / share sheet).
- **end_state:** Link copied/shared/opened.
- **failure_modes:** none.
- **parity:** MATCH, both Copy + Share; web additionally has an "Open Portal" link.
- **status:** OK
- **status_note:** n/a
### `customer-detail.entity-tabs`
- **label:** Jobs / Estimates / Invoices tabs
- **section:** tabs
- **actors:** office, owner
- **purpose:** Browse the customer's jobs, estimates, and invoices, and open each.
- **visibility:** web: four tabs (Jobs / Estimates / Invoices / Messages). Android: four tabs (Details / Messages / Estimates / Invoices) via a ScrollableTabRow; jobs render inside Details, Estimates + Invoices are their own tabs (2026-06-01).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** both per-tab `GET /jobs?customer_id=`, `GET /estimates?customer_id=`, `GET /invoices?customer_id=`; rows → `/jobs/:id`, `/estimates/:id`, `/invoices/:id`. Android Estimates/Invoices tabs lazy-load via `loadCustomerEstimates`/`loadCustomerInvoices` (repo `getEstimates(custId)`/`getInvoices(custId)`) on tab select, mirroring web.
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job / Estimate / Invoice detail.
- **failure_modes:** none.
- **parity:** MATCH, both platforms now browse the customer's jobs, estimates, and invoices (plus messages) and open each. Android reuses the shared `EstimateRow`/`InvoiceRow` composables (extracted from the Estimate/Invoice list screens) and the existing `estimates/{id}` / `invoices/{id}` detail routes.
- **status:** PARTIAL
- **status_note:** 2026-06-01: Android Customer Detail gained Estimates + Invoices tabs (full customer history on both platforms). Backend endpoints already supported `customer_id`; Android-only change. Web unchanged.
- **qa_2026-12-04:** QA#116 OPEN: Android loads jobs with `includeAllStatuses = true` (CustomerScreens.kt:119), so archived jobs show; web `/jobs?customer_id=` hides them. Std: W. QA#79 (part) OPEN: Android job rows print `scheduled_start.take(10)` (CustomerScreens.kt:582), a UTC date slice, so evening jobs can show the next day.

### `customer-detail.messages-send`
- **label:** Messages tab, view + send
- **section:** messages
- **actors:** office, owner
- **purpose:** See and reply to the SMS thread with this customer.
- **visibility:** Messages tab.
- **precondition:** an SMS conversation exists.
- **confirm:** n/a
- **route_chain:** load `GET /sms/customer/:id/messages`; send `POST /sms/conversations/:convId/send {message}`
- **request_body:** send `{ message }`
- **side_effects:** sends an SMS reply.
- **end_state:** web → message NOT sendable (see below); Android → opens the SMS thread screen.
- **failure_modes:** **fixed** (2026-05-31): web now derives `convId` from the first message object (`msgs[0]?.conversation_id`), mirroring Android `customerMessages.firstOrNull()?.conversationId`, so the send box enables and reply works once a thread exists. Starting a brand-new conversation (zero prior messages) is disabled on both web AND Android (parity-matched, pre-existing).
- **parity:** MATCH, both derive `conversationId`/`convId` from the message objects and reply to the existing thread; both disable send when there are zero prior messages.
- **status:** OK
- **status_note:** Phase 0 [SMS-CONV] (2026-05-31): web inline reply fixed (convId from first message object, like Android). Same fix as the Job-Detail messages tab. Empty-thread start remains disabled on both surfaces (parity-matched, not a regression).
- **qa_2026-12-04:** spot-check: still OK. `/sms/customer/:id/messages` is still a bare array (sms.js:219-229) and web still reads `msgs[0]?.conversation_id` (CustomerDetail.jsx:96).

### `customer-detail.qa24-delete-wrapper`
- **label:** Leftover web `customersApi.delete` (QA#24)
- **section:** header
- **actors:** none (no caller)
- **purpose:** QA#24 said web still calls DELETE customer, which B forbids.
- **visibility:** none.
- **route_chain:** `customersApi.delete` → `DELETE /customers/:id` (api.js:320-321) → B 403 (customers.js:469-473)
- **side_effects:** none (B refuses).
- **end_state:** no UI path reaches it.
- **failure_modes:** none today. A grep of web/src for `customersApi.delete`, `api.delete(` and `mutate('delete'` on `/customers/:id` finds no caller; only the wrapper itself is left.
- **parity:** n/a.
- **status:** OK (QA#24 fixed in code 2026-12-04, not yet deployed; was DEAD). Earlier: DEAD
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#24 fixed in code 2026-12-04 (not yet deployed): dead customersApi.delete removed from web api.js; web build OK, not click-tested yet. QA#24 PARTLY FIXED (2026-12-04): the UI callers are gone (P2.1l); the dead wrapper in api.js:320-321 is still there and should be removed.

---

## SCREEN-LEVEL DRIFT FLAGS

- **Web customer Messages can't send**, `/sms/customer/:id/messages` returns a bare array with no `conversation_id`, so web's `convId` is always null and the composer is hidden. Android reads `conversationId` off the messages and opens the thread. (Identical to the Job-Detail messages bug.)
- **Tab models RESOLVED (2026-06-01):** both platforms now browse jobs / estimates / invoices / messages. Web uses Jobs / Estimates / Invoices / Messages tabs; Android uses Details (jobs inline) / Messages / Estimates / Invoices. Android reuses the shared `EstimateRow`/`InvoiceRow` composables.
- **Stats card + editable Notes are web-only**, Android doesn't load `/customers/:id/stats` here and shows notes read-only.
- **This screen does not use `/customers/:id/history`**, it loads `/stats` + per-entity `?customer_id=` queries. (`/history` is the Job-Detail source.)
- **UNVERIFIED:** Android's lower Details list (jobs list, membership add UI, address) at CustomerScreens.kt 600–748, loads are present (`loadCustomerJobs`, `loadCustomerMemberships`, `loadPlans`) but the exact add-membership interaction was not read. (Estimates/invoices browsing is now built on Android as its own tabs.)
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#24 (web build OK, not click-tested yet), QA#34 (not tested: needs a save on staging), QA#36 (not tested: needs deploy), QA#37 (not tested on Android yet (emulator sign-in pending)); partly fixed: QA#35 (still open: server fan-out fix pending deploy).
- **QA pass 2026-12-04:** the "Web customer Messages can't send" flag above is history: fixed 2026-05-31 (convId from the first message, CustomerDetail.jsx:96); re-checked today, still fixed.
- **QA pass 2026-12-04:** the UNVERIFIED Android add-membership interaction is now read: add dialog (CustomerScreens.kt:643) plus a row menu with Schedule Next / Pause / Cancel / Remove (:1295-1301). Web has only Add (QA#75).
- **QA pass 2026-12-04:** web stat tiles read the wrong fields and show $0 / 0 (QA#35); membership rows have no plan name on both (QA#36); the web form drops type and extra contacts (QA#34) and can't clear fields (QA#86).

## 2026-12-11 batch
- **QA#79 FIXED (Android):** stored timestamps are shown in the phone's zone (util formatLocalInstant) instead of raw UTC slices: call log, Second Chance call date, SMS thread times, customer Jobs tab (job zone), History tab (job zone), timesheet clock in/out, network since/completed, payroll bonus date, restock request dates, estimate/invoice signed, deposit collected/paid. VERIFIED: Android call log shows local times (Aug 14, 11:28 PM). QA#116 (archived jobs on the tabs) still open.

## 2026-12-11 batch (G2)
- **QA#86 FIXED (both apps + server):** PUT /customers/:id writes only the fields the client sends and a blank value clears the field (first_name and type cannot be blanked). Web form sends null for blanks; Android edit now sends "" (Gson drops nulls); web inline Notes sends only {notes}. VERIFIED: web zip 23451 then cleared to null, other fields kept (address, city, state, email); Android zip cleared to null.
- **QA#113 FIXED (web):** Additional Contacts lists only non-primary rows (same as Android), with their label badge; no X on primary rows. VERIFIED (extra phone "mobile", extra email "personal").
- **QA#75 FIXED (web + server):** web Memberships rows show frequency, price and Next date, with Manage: Schedule Next Job, Pause / Reactivate, Cancel Membership, Remove (confirm). Server bugs that broke these on BOTH apps: PUT /memberships/:id wrote updated_at (no such column, 500 on every pause/cancel); POST /memberships/:id/create-next-job inserted non-existent job columns and no job number (now a real job: next JOB number, unscheduled unless a tech is given, due date in the description, next date advanced). VERIFIED web Pause, Reactivate, Schedule Next Job (JOB-00029, next date Jan 5 2027 to Jan 5 2028); Android Pause and Reactivate.
- **QA#116 FIXED (Android):** customer jobs load without include_all_statuses, so archived jobs are hidden like web. Code check only (QA34 has no archived job).
- **QA#35 VERIFIED:** stats come from subqueries (no fan-out) and web reads total_jobs/total_spent/open_estimates/outstanding (QA34: 1 job).
- **QA#37 VERIFIED in code:** Android enrolment creates no jobs.

## 2026-12-13 Estimates tab
- Option (Good/Better/Best) estimates show each option's own total on their own line (David's 63), same as Android, which uses the same row as the Estimates list.

## 2026-12-15 David's 110: Billing Agreement card (staging)
### `customer-detail.billing-agreement`
- **label:** Billing Agreement: Set Up / New Agreement, Edit, Send, Resend, Copy Link, View, Void; Balance + Past due
- **actors:** owner, office (changes need customers:full)
- **visibility:** always on the Details list (web: below Memberships; Android: above Customer Portal).
- **route_chain:** `GET /billing-agreements/customer/:id` (agreements, active, balance) and `/billing-agreements/meta`; Set Up → `POST /billing-agreements` (draft from the company's text, Net 30, Card + Check) → edit dialog; Save → `PUT /billing-agreements/:id` (drafts only; 409 after send); Delete → `DELETE`; Send → dialog with Email (prefilled with the customer email) → `POST /:id/send {email}` or Copy Link → `{send_email:false}` (link to clipboard); View (sent/signed) shows the frozen text, Void → `POST /:id/void` (confirm), Open Page → the public sign page.
- **editable:** payment terms (Due on receipt, Net 15/30/45/60/90 or custom days), payment method chips, late fee text, the whole agreement text. Placeholders {{company}} {{customer}} {{date}} {{terms}} {{payment_methods}} {{late_fee}} fill in when sent; after sending the text is frozen.
- **side_effects:** signing (customer, /sign/agreement/:token) makes the customer commercial, sets invoice terms/due dates, and turns on reminders (3 days before, due day, every 7 days overdue).
- **parity:** MATCH (web BillingAgreementCard.jsx; Android ui/customers/BillingAgreement.kt).
- **VERIFIED staging:** web (Playwright 390px) and Android emulator: New Agreement → edit text → Save → Draft → Send → Copy Link → Waiting for signature → View → Void. TEST BizAccount QA.

## 2026-12-15 David's 112: business account details (staging)
- Business accounts show a "Business account" tag, "Contact:" and "Tax ID:" lines; address card titled "HQ / Billing Address".
- New **Service Locations** card (business accounts only): HQ first, then each site (name, address, note). "+ Add" (customers edit_self, and only for customers you can reach), Edit / Remove per site (customers full). Remove hides the site from new jobs; past jobs keep their address. Dialog fields: Location name, Address, City, State, Zip, Note.
- Billing Agreement view (web and Android) shows "Customer tax ID" and "Our tax ID" (frozen when the agreement is sent); the customer's signing page shows both too. VERIFIED Android view and web card.
- Roles VERIFIED: dispatcher and manager list/add/edit/remove; technician 403 on a customer that is not theirs.

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Add Job (header +, empty state) only with "Can create new jobs". Memberships on the customer: list only if he has a job for this customer; writes need customers Full.

## 2026-12-17 round 2 (David) - staging
- **Notes "Failed to save" fixed:** PUT /customers/:id was customers Full only, so a team tech (customers "Edit own") got 403. Now requireCustomerOwnership('edit_self'): Edit own may save customers of his own jobs; another customer is still 403.
- **Edit customer = the customers permission** (View / Edit own / Full on the profile). Below Edit own: pencil, Add Phone/Email and contact delete are hidden and Notes is read only (web + Android).
- **+ (new job)** follows "Can create new jobs" and opens the same New Job form (POST /jobs, same server checks).
- **Add Phone / Add Email on phone web:** the input now takes its own full-width line with 16px text (no iPhone zoom), buttons under it; QA at 375px: no sideways overflow.

## 2026-12-18 texting consent record (staging, hidden while TEXTING_REGISTRATION is off)
### `customer-detail.sms-consent`
- **visibility:** web `components/SmsConsentCard.jsx` (after the Billing Agreement card); Android `ui/customers/SmsConsentRow.kt` (after BillingAgreementCard). Shown only when `GET /customers/:id/sms-consent` returns `available:true`.
- **shows:** per phone the newest record: "Agreed to texts" / "Opted out", how (Verbal, Written, Online booking form, Text reply, Other), by whom, date, note. "Not recorded yet" when none.
- **Record consent / Record opt-out:** dialog (web Modal, Android AlertDialog) with How + optional note, `POST /customers/:id/sms-consent { status, method, note }` (201; 404 while the switch is off; text_reply refused, those come from inbound STOP/START by themselves).
- **automatic (only while switched on):** inbound STOP words record revoked; START/YES record granted only after a STOP. Online booking records online_booking when the customer ticks the texting box.
