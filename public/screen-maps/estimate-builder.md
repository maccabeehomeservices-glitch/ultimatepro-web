# Screen Map, Estimate Builder / Detail

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `estimate-builder` |
| `display_name` | Estimate Builder / Detail |
| `surfaces` | android, web |
| `route_android` | `estimates/{id}` → `EstimateDetailScreen` (EstimateScreens.kt 657–1021); builder `estimates/build/{jobId}` etc. → `EstimateBuildScreen` (1076+) |
| `route_web` | `/estimates/:id` → `EstimateDetail` (EstimateDetail.jsx, 758 lines); builder `/estimates/new` & `/estimates/:id/edit` → `EstimateBuilder` |
| `primary_actors` | office, owner, tech |
| `purpose` | Author and close an estimate: review line items (or Good/Better/Best tiers), send it for signature, capture a signature, collect a deposit, then convert it to an invoice. Web does the actions inline (modals + a 10s poll while waiting for a remote signature); Android routes sign / send / present-tiers / deposit to dedicated screens. |
| `last_verified` | 2026-12-16 · QA#149 answers: Taxable switch overrides per line, Presentation Mode buttons, lines show SKU and an editable description, Android got + Add / edit in place / reorder (VERIFIED web + Android). Earlier same day · QA#149: builder picker, bottom bar and section subtotals match Android (VERIFIED on staging). Prior: 2026-12-14 · item 103: edit drops the signature, convert offers Replace on the estimate's own invoice (convert-to-invoice, edit rewritten). Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#4 (not tested on Android yet (emulator sign-in pending)), QA#13 (not tested on Android yet (emulator sign-in pending)), QA#28 (tested on web), QA#31 (web build OK, not click-tested yet); still open: QA#6 (awaiting David's decision). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Added QA#4, 6, 13, 28, 31, 58, 59, 60, 61, 63, 107, 110, 111 and QA#KEEPADD (all OPEN). Downgraded send-for-signature, get-signature, present-gbb, convert-to-invoice, collect-deposit, deposit-settings, edit to PARTIAL. Builder save payload now read. Prior: 2026-06-07 · Web estimate fixes (2645a04): **Attach Photo** now uses the 2-step (upload to `/uploads` → POST `{url}` to add-photo): was a raw multipart file → 400; **Present GBB** now presents selectable tiers → `select-tier {tier_id}` (sets the estimate total) → sign: was mis-wired to the signature modal (signed with an unset total). Both mirror the backend contract + Android. Prior: 2026-05-31 Phase 0 [SIG] fix, f942dcf. |

### load_sequence
`GET /estimates/:id` returns the estimate + flattened `cust_*`. For GBB estimates the web detail also pulls `GET /estimates/:id/tiers`. While `status === 'sent'`, web polls `refetch()` every **10 s** to catch a remote signature.

### entry_points
- **Android:** Estimate list, Job Detail "Create/View Estimate", estimate sub-flows (sign/send/present/deposit `popUpTo`).
- **Web:** Estimate list, Job Detail "+ Create Estimate" → `/estimates/new?job_id=&customer_id=`, "Edit Estimate" → `/estimates/:id/edit`.

> **NOTE:** The `EstimateBuilder`/`EstimateBuildScreen` internals (line-item editing, GBB tier authoring, the `POST /estimates` / `PUT /estimates/:id` save payload) were **not deep-read** this pass, marked UNVERIFIED. The actions below are the fully-audited Estimate **Detail** actions.
> **2026-12-04 update:** the web builder save payload was read (EstimateBuilder.jsx about :396-460): line items carry per-item `taxable`, `tax_rate`, `discount_pct`; the estimate-level tax toggle is not sent (QA#31). GBB tier authoring is still UNVERIFIED.

---

## ACTIONS

---

### `estimate-builder.back`
- **label:** Back
- **section:** top-bar
- **actors:** office, owner, tech
- **purpose:** Leave the estimate (web returns to the linked job if any, else the estimates list).
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Previous screen.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `estimate-builder.send-for-signature`
- **label:** Send for Signature / "Send for Remote Signature"
- **section:** actions
- **actors:** office, owner
- **purpose:** Email/SMS the estimate so the customer can sign remotely.
- **visibility:** web: when `!isSigned`. Android: unsigned (button varies by GBB/non-GBB).
- **precondition:** Estimate has a customer.
- **confirm:** web recipient-picker modal (email/phone + add-new + save-to-profile).
- **route_chain:** `POST /estimates/:id/send`
- **request_body:** web `estimatesApi.send(id, {emails, phones, send_email, send_sms})`
- **side_effects:** sends the estimate; sets status `sent` (web then polls every 10 s for the remote signature).
- **end_state:** Estimate sent; awaiting signature.
- **failure_modes:** none observed.
- **parity:** PARTIAL, same endpoint; web inline modal + 10s poll, Android dedicated `EstimateSendScreen`.
- **status:** PARTIAL (2026-12-04, QA#6)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#6 still OPEN, awaiting David's decision. Web persists newly-typed recipients to the customer profile after a successful send. **QA#6 (OPEN, Low):** per David, only "put the company name in the document number". The PDF is still `estimate-NUMBER.pdf` with no company part (backend estimates.js:381).

### `estimate-builder.get-signature`
- **label:** "✍️ Get Signature"
- **section:** actions
- **actors:** office, owner, tech
- **purpose:** Capture an in-person customer signature (moves the estimate to `approved`).
- **visibility:** web: always (button) + the signature modal. Android: non-GBB "Get Signature" → dedicated `EstimateSignScreen`.
- **precondition:** n/a
- **confirm:** signature pad modal (web), with a signer-name field.
- **route_chain:** `POST /estimates/:id/sign`
- **request_body:** web `estimatesApi.captureSignature(id, base64, signerName)` → `{ signature, signer_name }`. Backend (estimates.js 597–598) reads `{ signature, signer_name }`. Keys now match.
- **side_effects:** sets `customer_signature`, `status='approved'`, `approved_at`; fires Joby `estimate_approved`; emails the office; pushes "Estimate Signed".
- **end_state:** web → signature saved, estimate status → `approved`.
- **failure_modes:** none observed.
- **parity:** MATCH, web posts `{ signature, signer_name }` inline; Android signs on `EstimateSignScreen` (`signEstimate` → `{ signature, signer_name }`, CrmRepository.kt:334). Same key both surfaces.
- **status:** PARTIAL (2026-12-04, QA#107)
- **status_note:** Phase 0 [SIG] fix (2026-05-31): web now sends `{ signature, signer_name }` matching backend estimates.js:597. Web estimate signing works; on success the backend emails `OFFICE_EMAIL` and pushes to the company. **QA#107 (OPEN):** web shows Get Signature with no status check, so it appears on already signed estimates and re-signs with no confirm (EstimateDetail.jsx:631-642). Std: Android.

### `estimate-builder.qa59-signature-display`
- **label:** Show signature (web)
- **section:** actions
- **actors:** office, owner, tech
- **purpose:** Show the captured signature and its date on the estimate detail.
- **visibility:** web estimate detail after signing.
- **route_chain:** `GET /estimates/:id`
- **side_effects:** none (read).
- **end_state:** signature block never renders.
- **parity:** DIVERGENT. Web reads `signature` / `signed_at` (EstimateDetail.jsx:417,551-563); B stores `customer_signature` / `customer_signature_date`. Std: Android.
- **status:** BROKEN (QA#59, OPEN 2026-12-04)
- **status_note:** isSigned still works via `status === 'approved'`; only the display is lost.

### `estimate-builder.present-gbb`
- **label:** "📊 Present GBB Options"
- **section:** actions
- **actors:** office, owner
- **purpose:** (Intended) present the Good/Better/Best tier options to the customer for selection.
- **visibility:** web: GBB estimate, not signed, status != sent.
- **precondition:** GBB presentation mode.
- **confirm:** n/a
- **route_chain:** web button → selectable tier picker → **Confirm Selection & Sign** → `POST /estimates/:id/select-tier {tier_id}` (copies the tier's totals onto the estimate) → opens the signature modal → `POST /estimates/:id/sign`. Mirrors Android's `PresentTiersScreen`.
- **request_body:** select-tier `{ tier_id }`; then sign `{ signature, signer_name }`.
- **side_effects:** select-tier sets `selected_tier_id` + the estimate's `line_items`/`subtotal`/`tax_total`/`discount_total`/`total` to the chosen tier; signing then captures against that total.
- **end_state:** tier chosen, estimate signed at the selected tier's amount.
- **failure_modes:** signing is blocked until a tier is selected (the money guard).
- **parity:** MATCH _(web fixed 2026-06-07, 2645a04)_ — present → select-tier → sign, mirroring Android. Pre-fix: web's button opened the signature modal directly, signing with an unset total.
- **status:** PARTIAL (2026-12-04, QA#60, QA#111) _(flow FIXED 2026-06-07)_
- **status_note:** Reuses the existing TierCard + signature modal + `estimatesApi.selectTier`. Non-GBB estimates sign unchanged. **QA#60 (OPEN):** TierCard shows `tier.name || tier.tier_name` but B sends `tier_label` (estimates.js:354), so titles are blank; it marks the chosen tier from `tier.is_selected`, which B never sends (B has `selected_tier_id`), so the detail and the customer-facing Present view never mark the pick (EstimateDetail.jsx:22-36). Std: Android. **QA#111 (OPEN):** the GBB total before a tier is picked differs (web active tab, Android first tier).

### `estimate-builder.convert-to-invoice`
- **label:** Convert to Invoice / "→ Invoice"
- **section:** actions
- **actors:** office, owner
- **purpose:** Turn a signed estimate into an invoice.
- **visibility:** web: when signed (`customer_signature` or `signature_url`). Android: when `isSigned`, plus the "Add to Invoice?" prompt right after signing.
- **precondition:** Signed estimate (backend refuses unsigned).
- **confirm:** `GET /estimates/:id/convert-options` first. If it returns an `open_invoice`, a pop-up: (a) job has another unpaid invoice (David's 75): Cancel / Replace / Keep & Add; (b) `own_invoice: true` (David's 103: this estimate was edited after it was converted): title "This estimate is already an invoice", Cancel / Replace only. Replace is disabled when the invoice is closed. On the estimate's own invoice (103), a deposit or partial payment no longer blocks Replace (David's Q3, 2026-12-14): the pop-up says "$X already paid stays on the invoice. The balance is worked out again..."; paid in full blocks it with "That invoice is paid in full... Put the extra work on a new invoice." On another unpaid invoice (75), Replace still needs nothing paid.
- **route_chain:** `POST /estimates/:id/convert-to-invoice` with `{}` (new invoice) or `{ mode: keep_add | replace, invoice_id }`.
- **request_body:** see route_chain.
- **side_effects:** new invoice (estimate's items, discount rows, tax), or the chosen invoice's items replaced / added to. Re-convert Replace (103) swaps only this estimate's old lines (saved at the first edit in `reconvert_prev_items`) for its edited lines; other estimates' lines and lines added on the invoice stay; copies the estimate's Add tax choice to its own invoice; clears the invoice signature and `needs_reconvert`. Q3: payments stay; balance = total minus paid (never below 0); status goes to `paid` when payments cover the new total; the reply carries `customer_credit` (paid minus new total) and the invoice then shows "Customer credit, refund due". convert-options adds `paid_in_full`.
- **end_state:** Navigate to the invoice (web); Android returns to the job after the sign-then-convert path.
- **failure_modes:** 409 when an edited estimate's convert comes with no mode or keep_add ("Choose Replace..."); A repeat convert returns the same invoice (no duplicates).
- **parity:** MATCH (server decides; both clients show the same pop-up text).
- **status:** WORKING (2026-12-14, item 103: tested on staging web 390px and Android emulator)
- **status_note:** Item 103 test: EST-00070 (web) and EST-00071 (Android): sign, convert, edit out a $50 part, re-sign, Replace. The invoice went from $332.50 to $282.50, still one invoice. Keep & Add case (API, JOB-00059): INV-00065 kept EST-00073's lines when EST-00072 was replaced ($810) and the reverse ($860). A percentage discount is saved as fixed dollars ("Discount (5%)" -$17.50) and does not resize when items change (open question for David).

### `estimate-builder.collect-deposit`
- **label:** Collect Deposit
- **section:** actions
- **actors:** office, owner
- **purpose:** Record a deposit payment against a signed, deposit-required estimate.
- **visibility:** web: `isSigned && deposit_required && !deposit_collected`. Android: signed + deposit-required + not collected.
- **precondition:** Deposit required and not yet collected.
- **confirm:** web modal (method + amount).
- **route_chain:** manual: `POST /estimates/:id/collect-deposit`. **P2.38 ScanPay:** `POST /estimates/:id/deposit-scanpay-qr` (on-screen QR) | `POST /estimates/:id/deposit-scanpay-link {method}` (SMS+email) | `GET /estimates/:id/deposit-status` (poll).
- **request_body:** manual — web `estimatesApi.collectDeposit(id, Number(amount), method)` → `{ amount_collected, payment_method }`, **correct keys**. ScanPay — `depositScanpayQr(id)` / `depositScanpayLink(id,'both')`; amount computed server-side (fixed → deposit_amount; percentage → total×pct/100).
- **side_effects:** manual inserts a `completed` `payments` row + sets `deposit_collected/_at/_payment_id` + job→`holding`. ScanPay inserts a `pending` estimate-scoped row (invoice_id NULL, estimate_id set); the ScanPay **webhook** then marks the deposit collected (same columns + job holding + owner notify). convert-to-invoice re-parents the row (P2.29) and credits the ACTUAL collected dollars (percentage handled).
- **end_state:** Deposit recorded (manually or via ScanPay); job → holding.
- **failure_modes:** ScanPay/SMS/email failures are isolated (never fail signing). Known limitation: multiple live links let a customer pay twice (mirrors invoice ScanPay); CRM records one deposit, no auto-void of the extra ScanPay charge.
- **parity:** MATCH — both platforms now offer ScanPay QR (customer-present) + Send Link + manual; web inline modal vs Android `DepositCollectionScreen`. [P2.38]
- **status:** PARTIAL (2026-12-04, QA#61)
- **status_note:** This is the *correct* deposit path; contrast the Job-Detail deposit (wrong keys + non-existent estimate_id). **QA#61 (OPEN):** web "Record deposit manually" starts with amount `''` (EstimateDetail.jsx:87); the deposit amount is only a placeholder (:811), so an untouched form sends 0 and gets a generic error. Std: Android (pre-fills the computed dollars).

### `estimate-builder.qa28-deposit-pct-display`
- **label:** Deposit amount display (web)
- **section:** actions
- **actors:** office, owner
- **purpose:** Show the deposit the customer owes.
- **visibility:** web estimate detail when a deposit is required.
- **route_chain:** `GET /estimates/:id`
- **end_state:** a percentage deposit (e.g. 10%) shows as $10.00.
- **parity:** DIVERGENT. Web formats `deposit_amount` as currency without checking `deposit_type` (EstimateDetail.jsx:571, :766). Android shows the computed amount.
- **status:** OK (QA#28 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#28, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#28 fixed in code 2026-12-04 (not yet deployed): web shows a % deposit in dollars plus "% of total"; tested on web. n/a

### `estimate-builder.deposit-settings`
- **label:** Deposit settings (require + amount + type)
- **section:** deposit dialog
- **actors:** office, owner
- **purpose:** Configure whether a deposit is required and how much.
- **visibility:** Android: `DepositSettingsDialog` on the detail screen. Web sets deposit options in the builder, not on the detail.
- **precondition:** n/a
- **confirm:** dialog.
- **route_chain:** `PUT /estimates/:id/deposit-settings`
- **request_body:** `vm.saveDepositSettings(id, required, amount, type)` → `{ deposit_required, deposit_amount, deposit_type }`
- **side_effects:** updates the estimate's deposit columns.
- **end_state:** Deposit config saved.
- **failure_modes:** none observed.
- **P2.38 fix:** web's builder now ACTUALLY persists deposit settings on save (`handleSave` calls `updateDepositSettings`; it previously dropped the fields, so the web deposit path was dead). UI `flat`/`percent` ↔ backend `fixed`/`percentage`.
- **parity:** MATCH — Android sets deposits via `DepositSettingsDialog`; web configures + now persists them inside the builder.
- **status:** PARTIAL (2026-12-04, QA#107)
- **status_note:** QA#107 (OPEN): Android edits the deposit on the detail screen; web only in the builder. Std: Android.
### `estimate-builder.edit`
- **label:** Edit Estimate (web button; Android pencil)
- **section:** actions
- **actors:** office, owner
- **purpose:** Open the builder to change the estimate.
- **visibility:** always (both).
- **precondition:** n/a
- **confirm:** both: "Editing will require a new signature. Continue?" when the estimate is signed.
- **route_chain:** builder Save → `PUT /estimates/:id` (then `PUT /estimates/:id/tax`, deposit settings).
- **request_body:** `{ title, notes, terms, line_items, ... }`
- **side_effects:** David's 103: if the estimate was signed and the items, total or terms changed, the backend clears the signature (`customer_signature`, `signature_url`, name, date, ip, `approved_at`), sets status back to `sent` (if it was sent) or `draft`, and returns `requires_resign: true`. If it was already converted, `needs_reconvert = true` so Convert offers Replace on that invoice. A save with no change keeps the signature.
- **end_state:** Detail shows Get Signature / Send for Signature again; Convert is hidden until re-signed.
- **failure_modes:** none observed.
- **parity:** MATCH.
- **status:** WORKING (2026-12-14, item 103: tested web + Android)
- **status_note:** Before 103 the save kept the old signature and Approved status, and Convert answered "already converted" with the old invoice.

### `estimate-builder.qa58-android-edit-no-job`
- **label:** Edit with no job (Android)
- **section:** actions
- **actors:** office, owner
- **purpose:** Edit an estimate that has no linked job.
- **visibility:** Android estimate detail, estimate with no job.
- **route_chain:** none (save returns early)
- **end_state:** nothing happens, no message.
- **parity:** DIVERGENT. Edit route passes `jobId = ""` (Navigation.kt:510-518); `save()` does `?: return` when no customer is found (EstimateScreens.kt:317). Std: web.
- **status:** DEAD (QA#58, OPEN 2026-12-04)
- **status_note:** per QA; `loadExisting` not re-checked by hand.

### `estimate-builder.qa31-builder-tax`
- **label:** Builder tax toggle (web)
- **section:** builder
- **actors:** office, owner
- **purpose:** Apply tax to the estimate in the builder.
- **visibility:** web builder Tax toggle + Tax Rate field.
- **route_chain:** `POST /estimates` / `PUT /estimates/:id`
- **end_state:** the builder shows a taxed total that is never saved; the customer total differs.
- **parity:** DIVERGENT. Total uses `taxEnabled`/`taxRate` (EstimateBuilder.jsx:38-41,348,883-886); `handleSave` sends only per-item `taxable`/`tax_rate`. Std: B per-item tax; Android has no toggle.
- **status:** OK (QA#31 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#31, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#31 fixed in code 2026-12-04 (not yet deployed): web builder uses per-item tax; the estimate-level toggle was removed; web build OK, not click-tested yet. n/a

### `estimate-builder.qa4-discount-pct-label`
- **label:** % discount label (Android)
- **section:** builder
- **actors:** office, owner, tech
- **purpose:** Name a percent discount line with its rate.
- **visibility:** Android DiscountDialog, % mode.
- **route_chain:** none (line item name)
- **end_state:** 10% is labelled "(1%)", 20% "(2%)".
- **parity:** Android-only bug: `amount.trimEnd('0').trimEnd('.')` (EstimateScreens.kt:1542). Dollar value is right.
- **status:** OK (QA#4 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#4, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#4 fixed in code 2026-12-04 (not yet deployed): Android % label keeps real zeros (BigDecimal strip); not tested on Android yet (emulator sign-in pending). n/a

### `estimate-builder.qa13-valid-until-iso`
- **label:** Valid-until date (Android)
- **section:** display
- **actors:** office, owner, tech
- **purpose:** Show when the estimate expires.
- **route_chain:** `GET /estimates/:id`
- **end_state:** raw ISO string shown.
- **parity:** Android prints `valid_until` as-is (EstimateScreens.kt:698, :803). Web formats it.
- **status:** OK (QA#13 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL (QA#13, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#13 fixed in code 2026-12-04 (not yet deployed): Android util/DateOnly.kt formatDateOnly on valid-until dates; not tested on Android yet (emulator sign-in pending). n/a

### `estimate-builder.qa110-signed-filter`
- **label:** Estimates "Signed" filter (web list page)
- **section:** list
- **actors:** office, owner
- **purpose:** Filter the estimates list to signed ones.
- **route_chain:** `GET /estimates?status=signed`
- **end_state:** always empty (signed estimates have status `approved`).
- **parity:** web Estimates.jsx:12,27. The list page has no atlas of its own; logged here.
- **status:** BROKEN (QA#110, OPEN 2026-12-04)
- **status_note:** the invoice half of QA#110 ("Unpaid") is on invoice-detail.

### `estimate-builder.delete`
- **label:** Delete Estimate
- **section:** actions
- **actors:** office, owner
- **purpose:** Delete the estimate.
- **visibility:** web: only when `!isSigned`. Android: always (confirm dialog).
- **precondition:** n/a
- **confirm:** confirm modal/dialog both.
- **route_chain:** `DELETE /estimates/:id`
- **request_body:** n/a
- **side_effects:** deletes the estimate row.
- **end_state:** web navigates to the linked job or back; Android pops back.
- **failure_modes:** none observed.
- **parity:** PARTIAL, web hides delete once signed; Android allows it with a confirm.
- **status:** OK
- **status_note:** n/a
### `estimate-builder.attach-photo` (REMOVED 2026-12-13)
- **status:** REMOVED on web (staging, David 2026-12-13: "Remove it from web"). Photos are added only on Job Details (Before / After), same as Android, which never had a photo button on the estimate screen.
- **was:** "ATTACHMENTS" with "📷 Take Photo" + "📎 From Gallery" (production: one "📎 Attach Photo"), `POST /uploads` then `POST /estimates/:id/add-photo`.
- **data:** photos already attached to an estimate stay in `estimates.before_photos` / `after_photos` (nothing deleted). The backend add-photo route is unchanged. The web estimate page never displayed them; the sent PDF uses the job's photos.
- **parity:** MATCH (no photo-add on the estimate screen on either app).
- **verified:** Playwright additions-parity.spec.js (estimate page has no photo buttons or file inputs; Job Details keeps Before/After Camera + Gallery).

---

## DISCOUNTS (P2.14 GAP 2 — 2026-07-07)

- **Representation (both platforms):** a discount is a **line item with `item_type='discount'`** carrying a fixed-**dollar** `unit_price`, sent inside `line_items[]`. Backend `calcTotals` (estimates.js/invoices.js) **subtracts** discount lines from `subtotal`; the invoice-level `discount_pct`/`discount_total` mechanism is **unused by both clients** (`discount_total` persists as 0). Convert-to-invoice copies the discounted `subtotal/total` verbatim. This is the parity baseline — no backend change in P2.14.
- **Web %/$ toggle (new):** the Discounts section rows now have a **$ / %** selector (mirrors Android's `DiscountDialog`). In **%** mode the entered percent is converted to dollars against the section's services+materials subtotal and stored in `unit_price`; the percent lives in a **UI-only** field (`_discountMode`/`_discountPctUi`) that is **never sent** (handleSave maps explicit fields only) — critical, because the backend applies any per-line `discount_pct` on top. Removed the dead top-level `discount_pct: 0` from the save payload.
- **Contract-proven:** estimates.test.js P2.14 — a `$100` discount on a `$1000` service → stored `subtotal 900 / discount_total 0 / total 900`; convert-to-invoice carries `750` on a `$250` discount.

## SCREEN-LEVEL DRIFT FLAGS

- **Web estimate signature now works**, Phase 0 [SIG] fix (2026-05-31): `captureSignature` sends `{ signature, signer_name }` matching `/estimates/:id/sign` (estimates.js:597) and Android. (The Job-Detail signature, separate route reading `signature_url`, remains a follow-up.)
- **Web "Present GBB Options" is mis-wired**, it opens the (broken) signature modal instead of presenting tiers; Android has a real `PresentTiersScreen` + `POST /estimates/:id/select-tier`. Web reads `/tiers` for display but never calls select-tier. **FIXED 2026-06-07 (2645a04), re-checked 2026-12-04:** web now calls select-tier then signs. (Tier titles and selection marking still wrong, QA#60.)
- **Web "Attach Photo" is broken**, posts a multipart file to an endpoint that expects a JSON `{url}` and has no multer → 400. Android sends `{url}` → works. **FIXED 2026-06-07 (2645a04), re-checked 2026-12-04.**
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#4 (not tested on Android yet (emulator sign-in pending)), QA#13 (not tested on Android yet (emulator sign-in pending)), QA#28 (tested on web), QA#31 (web build OK, not click-tested yet); still open: QA#6 (awaiting David's decision).
- **QA pass 2026-12-04 (all OPEN):** QA#31, QA#59, QA#28, QA#110 broken; QA#58 dead; QA#4 broken (Android label); QA#13, QA#60, QA#61, QA#63, QA#107, QA#111, QA#6, QA#KEEPADD partial.
- **`collect-deposit` here is the CORRECT path** (sends `{amount_collected, payment_method}`), unlike the Job-Detail deposit (wrong keys + non-existent `estimate_id`).
- **Structural divergence:** web inline modals + a 10s remote-signature poll; Android routes sign/send/present/deposit to dedicated screens and guards edit-after-signed with a re-sign warning.
- **`deposit-settings` is Android-only on the detail screen** (web configures deposits in the builder).
- **UNVERIFIED:** the `EstimateBuilder`/`EstimateBuildScreen` save payload (`POST /estimates` / `PUT /estimates/:id`), GBB tier authoring, and the `select-tier` request body beyond `{tier_id}`.

## TYPE-FILTERED PICKERS + LABOR SECTION (P2.22 — 2026-07-07)

- **Sections:** the builder's first line-item section is now **"Labor"** (was "Services") on both platforms, tagging its lines `item_type='labor'`; "Materials" unchanged. `splitLineItemsByType` still buckets `service`+`labor` together, so existing estimates render fine. Customer-facing present/detail group labels also read "Labor".
- **Type-filtered pickers (David field report):** tapping **Add Labor** opens the pricebook picker showing **only labor** items; **Add Material** shows only material. Backend `GET /pricebook/items?type=` does the filtering (types were reduced to labor|material in P2.14, so the filter is clean). Web: the picker fetch appends `&type=` from the section; Android: the type is threaded through the `pricebook/all?type=` route to `PricebookItemListScreen`.
- **"Show all" escape hatch (David):** each type-filtered picker has a **Labor/Materials only ↔ Show all** toggle (web: pill tabs in the modal; Android: FilterChips above the list) so any item is still reachable.
- Non-issues: after the P2.14 CHECK tightening there are no null-typed pricebook items; custom one-off lines aren't pricebook items so the filter doesn't affect them.

- **QA part 1, 2026-12-05 (pushed to staging):** QA#58 (Android edit with no job), QA#59 (web signature fields), QA#63 (convert needs a signature: server 400 + both apps hide Convert until signed), QA#6 (PDF name has the company name) fixed and VERIFIED on staging; QA#60 (tier_label titles + selected_tier_id marking) and QA#61 (deposit pre-filled) fixed in code, not tested live (no matching estimate). Web estimate attachments: Take Photo + From Gallery (QA#122). Web Get Signature hidden once signed (Android parity).

### `estimate-builder.tax-by-area` (OPEN, next fix batch)
- **label:** Tax by job address
- **status:** partial. Tax rates + "Add tax" are live on staging on both apps (QA#57, 2026-12-05).
- **open (David 2026-12-05):** each tax area = name + cities it covers (Google autocomplete) + rate + its own Tax labor switch (global switch moves into the area pop-up). Estimates and invoices take the job's city, find its area and apply that rate, shown as "Tax, Hampton Roads 6%". City in no area: no default rate; show "outside your tax areas" and a "Set tax rate" button; the typed % applies to that job and is added to the tax areas in Settings. Tax Rates screen: visible Edit and Delete on each area.
- **master switch:** the estimate "Add tax" control (built today, QA#57) stays the only on/off. Off = no tax at all (prices include tax). Only when it is on does the area lookup run (area rate, area labor switch, or "outside your tax areas" + Set tax rate). No second toggle, no auto-tax. INVOICES (David): an invoice converted from an estimate inherits the estimate Add tax decision; an item added later on that invoice goes into the grand total and, if tax is on, its tax (same area rate and labor rule) is added to the invoice tax line automatically (today added items get 0%). An invoice made with no estimate gets the same Add tax control as estimates, same rules.
- **endpoints:** GET/PUT /company/tax-settings

### `estimate-builder.email-spam-corporate` (QA#127, David's 79, OPEN, investigation only 2026-12-11)
- **label:** Estimate email lands in spam or never arrives at company domains
- **report (David):** estimate emails reach Gmail and Yahoo inboxes; customers on company or other domains get them in spam or never see them.
- **checked 2026-12-11 (look only):**
  - **DNS (ultimatepro.pro, nameservers launch1/2.spaceship.net):** DKIM s1/s2._domainkey CNAME to SendGrid u63704369.wl120 (keys resolve); return path em3452 CNAME to u63704369.wl120.sendgrid.net (SPF "include:sendgrid.net ~all"); DMARC "v=DMARC1; p=none;" (no rua, so no reports); MX mx.sendgrid.net (inbound parse); NO SPF TXT on the root; no link-branding records. SendGrid domain authentication is in place and valid. The Nov 8 "Welcome to Cloudflare" mail was only a new-account welcome: nameservers never moved to Cloudflare, and no SendGrid records are missing.
  - **Headers (Gmail, Dec 3, SendGrid IP 159.183.224.104):** SPF pass (em3452.ultimatepro.pro), DKIM pass d=ultimatepro.pro s1, DMARC pass and aligned (header.from ultimatepro.pro, policy none). Authentication is not the cause.
  - **From:** customer emails go From the company alias (Seaside: seaside@ultimatepro.pro, authenticated) or service@ultimatepro.pro with Reply-To the office email (utils/notify.js senderForCompany). Risk: Tier 2 sends From a company's own VERIFIED single-sender address (for example a gmail or a company domain) through SendGrid; that From domain is not ours, so DMARC fails for it (Yahoo/AOL reject, corporate filters treat it as spoofing). Seaside does not use it today.
  - **Size:** the EST-00276 email was about 7 MB (Gmail size estimate 6,969,176 bytes) because the PDF embeds full-size item photos and the logo (utils/pdf.js / pdf-gbb.js). Many corporate gateways quarantine or drop large mail.
  - **Attachment type:** the PDF goes out as application/octet-stream (estimates.js:489 passes no contentType), a type corporate scanners treat as suspicious.
  - **Links:** every link points at ultimatecrm-backend-production.up.railway.app (a shared hosting domain, not the From domain). Click tracking is off (links are not rewritten).
  - **Other:** shared SendGrid IP (one minor listing, bl.mailspike.net 127.0.0.11; not on Spamhaus, Barracuda, SpamCop); plain text part exists but is the HTML stripped (shows "&amp;"); no List-Unsubscribe (fine for one-to-one transactional mail); subject is encoded correctly (fine).
  - **Counter-evidence:** a corporate customer (livelmh.com) did receive EST-00276 and replied, so delivery is not blocked everywhere; it points at per-recipient filtering (size, attachment type, outside links) and possibly SendGrid suppressions (a past bounce makes SendGrid silently skip that address forever).
- **fix steps:**
  1. [DAVID, SendGrid dashboard] Activity feed for one failing customer address: delivered, deferred, blocked or bounced, and check Suppressions (bounces, blocks, spam reports); remove any wrong entries.
  2. [code] Shrink the PDF (downscale images before embedding) and send it as application/pdf; or attach nothing and send the link only.
  3. [code + DAVID DNS] Serve sign, portal and PDF links from our own domain (for example app.ultimatepro.pro, CNAME at Spaceship to Railway) instead of up.railway.app.
  4. [DAVID DNS] Add a root SPF TXT "v=spf1 include:sendgrid.net ~all" and a DMARC rua address to receive reports; later raise DMARC to quarantine once reports are clean.
  5. [DAVID, SendGrid] Link branding only if click tracking is ever turned on; dedicated IP later (paid plan) if volume grows.
  6. [code] Never send From a verified single sender whose domain is not authenticated (gmail, yahoo, unauthenticated company domains): use our alias From plus their Reply-To; build a real plain-text part.
- **status:** FIXED, LIVE on production 2026-12-13 (v2.1). Done in code: steps 2, 3 (links now https://api.ultimatepro.pro, APP_BASE_URL), 6 (From always on ultimatepro.pro, real plain-text part). Staging test landed in the Gmail inbox. Still optional for David: steps 1, 4, 5.

## 2026-12-11 batch (G4)
- **QA#110 FIXED (server):** GET /estimates?status=signed = customer signed (customer_signature_date or customer_signature), since signed estimates are stored approved. VERIFIED: 23 rows, all signed.
- **QA#107 FIXED (web):** Edit Estimate on a signed estimate asks "Editing will require a new signature. Continue?" (Android words); Get Signature already hidden once signed (VERIFIED 0 on EST-00032). Deposit card on the detail with Edit (draft/sent, unsigned) opening Deposit Settings: Require Deposit, Fixed $ / Percentage %, amount, "= $X deposit" preview, PUT /estimates/:id/deposit-settings (Android DepositSettingsDialog). VERIFIED on EST-00027 (25% = $75.00 saved, then restored to none).
- **Item 103 FIXED (2026-12-14, staging):** editing a signed estimate drops the signature and Approved status (back to sent/draft, Get Signature shows); Convert on an estimate that is already an invoice offers Replace only (Keep & Add would bill twice). Backend ce5c9a5, web e6cc54b + 369e9cf, Android 8cf630e. Tested web (EST-00070) and Android (EST-00071).
- **103d percent deposit follows the total (David, 2026-12-14, staging):** the server already stored a % deposit as the percent (deposit_type percentage, deposit_amount = 50) and worked out dollars from the current total everywhere (detail, collect, ScanPay deposit, PDF, customer sign page), so an edit already moved it. Added: live line in the builder "50% of $T = $X" (web + Android); GET /estimates/:id returns deposit_collected_amount, so a collected deposit shows what was paid ("$800.00 paid, 50% of total (now $1,000.00)") instead of re-working it from the new total; web Collect Deposit amount hint showed the raw percent, now dollars. A $ deposit stays fixed. Invoices only show a collected deposit (deposit_paid), which stays as paid. Backend a001e3b, web d384bb4, Android b485ab4. Tested: API EST-00077 50% $1,000 -> $800 after edit to $1,600; collected $800 then edited to $2,000: paid stays $800, requested now $1,000; EST-00078 fixed $300 stays $300. Web detail + builder live ($1,000 -> $800), Android detail + builder live ($1,000 -> $750, not saved).
- **Q3 Replace with money on the invoice (David, 2026-12-14, staging):** deposit then a part off, or work added: Replace allowed, payments kept, balance worked out again; payments over the new total: allowed, invoice shows "Customer credit $X, refund due"; paid in full: blocked (new invoice for extra work). Backend 9d7d4bb c8ad269, web 15c8eaa, Android c0ce6fb. Tested API EST-00075/INV-00069 ($350, $100 paid: $300 bal $200; $600 bal $500; $350 paid then $200: paid, credit $150; then Replace 409 paid in full); web pop-up EST-00076 and credit row INV-00069; Android pop-up + Replace EST-00076/INV-00070 ($280, $50 paid, now $200 bal $150) and credit row INV-00069 $150.
- **Percentage discount follows the lines (David's 103, 2026-12-14, staging):** a percentage discount keeps its percent on the line (`discount_percent`) and its dollars are worked out again from labor + materials whenever a line or price changes, up or down: live in the web builder, web invoice editor, Android builder and Android invoice editor, and on every server save (estimate edit, convert, invoice edit, Keep & Add, Replace). A fixed $ discount keeps its amount; typing over a percent row's amount makes it fixed. Older rows without the field count as a percentage when the name ends in "(N%)" (they update at their next save; until then the stored amount shows on detail screens). Server utils/discounts.js, web lib/discounts.js, Android DiscountMath.kt. Backend d716f9f, web a63c45d 60a352a 8a24f62, Android b5aba31 75e5156. Tested: API EST-00074/INV-00068 7.5% went $30 > $22.50 > $37.50 > $30 (invoice edit) > $45 (Replace), fixed $20 coupon unchanged; web builder EST-00070 -$15.00 then -$10.00 after removing a $100 part (Grand Total $285 > $190), web invoice editor INV-00066 $285 > $190; Android builder EST-00071 -$15.00 > -$10.00, Android invoice editor INV-00067 15.00 > 10.00 (not saved).
- **QA#111 PARKED (David):** which total to show on a GBB estimate before a tier is picked (web shows each tier card total, Android the first tier). Needs his call.
- **QA#60:** still not tested live (no GBB estimate on staging).

## 2026-12-11 batch (G8): tax by job address (David's 77, QA#57)
- **Settings, Tax Areas (both apps):** each area = name + cities (Google city suggestions: web Places Autocomplete (cities), Android Places predictions with the cities filter; typing "City, ST" + Add also works) + rate + its own Tax labor switch (the company-wide switch moved into each area); visible Edit and Delete per area; a city belongs to one area. Stored in companies.settings.tax.rates[{id,name,rate,labor_taxable,cities[{city,state}]}] via PUT /company/tax-settings; areas saved before this keep the old company labor value and no cities.
- **Lookup:** GET /company/tax-area?city=&state= returns the area or null ("outside your tax areas"); a 0% area is a match. POST /company/tax-areas/quick {city,state,rate} (any signed-in user, one transaction) adds the city as a new area (or uses the one someone just added) for "Set tax rate".
- **Estimates (both apps):** Add tax stays the master switch (off = no tax at all). Add tax takes the job's city (GET /estimates/:id now returns job_city/job_state), else the customer's; area found = its rate, materials always, labor by the area switch, discounts never; label "Tax, Hampton Roads 6%". City in no area = "<City, ST> is outside your tax areas" + rate field + Set tax rate (applies to the job, area added to Settings). The decision is stored on the estimate (migration 0051: tax_enabled, tax_area_name, tax_rate, tax_labor; PUT /estimates/:id/tax). Estimates taxed before this open unchanged (no snapshot = highest line rate, company labor switch).
- **Invoices (both apps):** convert copies the estimate's decision to the invoice; when tax is on, every invoice save taxes all lines by the rule, so items added later are taxed; a Tax card with Add tax / Remove tax (PUT /invoices/:id/tax re-taxes the lines; blocked on paid/void and when it would drop below what was collected) covers invoices made without an estimate.
- **VERIFIED on staging:** web estimate (job city Norfolk, area QA Hampton Roads 6%): labor off $0.00, labor on $18.00 on $300 labor, label "Tax, QA Hampton Roads 6%"; Suffolk, VA (no area) -> Set tax rate 5% created area "Suffolk, VA"; Remove = no tax, snapshot cleared. Android same estimate: $18.00 / $318.00, same snapshot. Web invoice DEMO-I-003: Add tax $45.00 on $750, added $100 material taxed ($51.00 total tax), Remove tax $0. Android invoice: Savannah, GA shows "outside your tax areas" + Set tax rate. Android Tax Areas: Places suggestion added Chesapeake, VA.
- **Not run live:** convert inheritance (needs a signed estimate; code check). PDFs and the sign page still label tax from the line rates ("Tax (6%)"), not the area name.
- **Staging data:** area "QA Hampton Roads" (6%, Norfolk + Chesapeake VA) left; Suffolk area removed; EST-00027 and DEMO-I-003 restored to no tax.
- **2026-12-11 follow-up:** convert inheritance VERIFIED (EST-00020 with QA Hampton Roads 6% converted to INV-00033: tax_enabled/area/rate/labor copied; an added $100 material was taxed $6.00). PDF and public sign page label "Tax, <area> N%" when the document stores an area. No city on the job or customer: pick an existing area or type a rate for that document only (both apps, estimate and invoice). A tax change on a signed invoice clears the signature and drops signed to sent (same as an item edit). States count only as 2-letter codes. Test data: INV-00033 (from EST-00020).

## 2026-12-13 batch 3 (David's 80, 81f)
- Notes have the mic (spoken text on top). Save shows the small top toast; leaving with unsaved changes asks first. On the estimate screen, notes are editable at any time (signed too) and save on their own (PATCH /estimates/:id/notes); deposit uses the company's enabled methods + Who collected.

## 2026-12-13 David's 75 and 63
- Convert: when the job has an open unpaid invoice, "This job already has an unpaid invoice": Keep & Add (adds items) or Replace (only while nothing was paid); POST convert-to-invoice {mode, invoice_id}; GET /estimates/:id/convert-options. Paid invoices never take items; the estimate is linked to the invoice so it cannot bill twice.
- Good/Better/Best: lists show each option's own total until one is picked; no combined or lowest total.

## 2026-12-13 list row for option estimates
- Estimates list: an unpicked Good/Better/Best estimate shows its option totals on their own line under the number and customer (status badge stays on the right). Same on Android EstimateRow.

## 2026-12-13 customer sign / pay pages show job photos (David)
- The customer pages opened from the emails (/sign/estimate/:token, /sign/invoice/:token, /pay/:token) show the job's Before Photos and After Photos (same photos as the estimate/invoice PDF), as small Cloudinary thumbnails that open the larger photo; placed at the very bottom, below everything (below the signature box on the sign pages, below the Pay button on the pay page), like the PDF; the rest of each page is unchanged (1e35ac4, David 2026-12-13). Data: job_photos {before[], after[]} on GET /api/public/estimates/:token, /api/public/invoices/:token, /api/payments/link/:token. Signing unchanged (verified: TEST invoice signed on the page).

## 2026-12-13 estimate email button
- The estimate email button reads "View & Sign" (one button to /sign/estimate/:token: full estimate, signature box, then photos).

## 2026-12-13 Discounts exactly like Android (David)
- Web builder Discounts: ONE "Add Discount" button (the Pricebook and + Add buttons and the per-row %/$ dropdown are gone) opening the same dialog as Android DiscountDialog: Fixed $ / Percentage % switch, Description, Amount ($ or %), preview "= -$X discount", Cancel / Add. A percentage is turned into dollars against the current labor + materials subtotal when added. Saved like Android: one item_type "discount" line, quantity 1, unit_price = dollars, name "Description (10%)" (or "Discount"). Rows show "name, -$X" with a remove X.
- Totals like Android Summary: Subtotal (labor + materials), Potential Savings -$X ("Discounts" on an option), Tax, Grand Total ("<Option> Total"). The separate Total card is gone.
- Phone: the Cancel / Save / Send bar now sits above the bottom menu bar (it was partly covered).
- Server math unchanged (discount lines lower the subtotal; discount_total only for an estimate-wide %), same for both apps. VERIFIED staging: TEST EST-00058 $200 labor + $100 part + 10% = web Subtotal $300, Potential Savings -$30, Grand Total $270; Android editor shows the same three rows; saved total $270; converted INV-00048 keeps the discount line (total $270). Playwright discount-parity.spec.js.
- **2026-12-14 (both apps):** a one-off rate ("Or a rate for this estimate only", no city) no longer borrows the name of an area with the same rate (it showed "Hampton Roads 6%"); it now reads "6% on materials..." and "Tax (6%)". The name-by-rate fallback stays only for estimates taxed before tax areas. Live tax test results: see invoice-detail.md 2026-12-14.

## 2026-12-14 voice to estimate
- **New action `estimate-builder.speak-items` (Speak items):** above Labor (web: top of the line items card; Android: above LABOR, also on the open option in Good/Better/Best). Hidden when the device/browser has no speech recognition. Opens "Speak the Items": the device's own speech to text, an editable box, this month's free count, Make lines.
- **Make lines calls `POST /ai/voice-lines` (doc_type estimate).** It returns a draft only; nothing is saved until Save. Price book matches come in at the company price (spoken price overrides, marked overridden); anything not in the price book is a **"Check this"** line with no price. **Save is blocked** ("Add a price for X before saving") until each one has a price; typing a price clears the chip.
- Discounts: a dollar amount is added as a discount row. A percent is turned into dollars against all labor + materials (like Add Discount); if no amount was said, the **Add Discount dialog opens prefilled** (name, %); if a line still needs a price, the Discounts section shows "Spoken: <name> <n>%. Price every line, then add it." with **Add it** (opens the same prefilled dialog), so the percent uses the real subtotal. Only the first such discount is kept.
- "add tax" runs the existing **Add tax** (job city area; no area opens Set tax rate); "no tax" runs Remove. Notes go on top of the notes box.
- Over the free monthly allowance without the add-on: the dialog shows the server's message (402) and nothing is added.

## 2026-12-14 voice gaps fixed (staging)
- **Every spoken discount is kept** (both apps). Two spoken percent discounts with a line still unpriced show as two "Spoken: … Add it" rows in Discounts; when all lines are priced the first opens Add Discount and the rest wait with "Add it".
- **Android: a typed price counts at once** (no need to tap the row's check mark first) and clears "Check this", same rule as web, so Save is not blocked by a priced line.
- **Android bottom bar is two rows:** "Get Signature" and "Send for Sig" on top (were cut to "Get" / "Send"), Save full width below.
- VERIFIED: web Playwright (two pending rows); Android emulator staging build (two pending rows, priced kick plate without the check mark, saved EST-00068).

## 2026-12-16 QA#148 focus fix (web bb85836)
- Item rows (name, qty, unit price, discount amount) no longer lose focus after one key on web. ItemSection is now called as a plain function, not <ItemSection />, so React keeps the same inputs between keystrokes. No change to buttons, routes or what is saved. VERIFIED on staging: price 719 typed straight through, name keeps focus.

## QA#149 (2026-12-16): create estimate matches Android (staging)

- **Price book picker** (web `components/PricebookPicker.jsx`, web 1775a01, faf8243): same flow as Android `PricebookItemListScreen` / `PricebookItemDetailScreen`. Opened by "Add from Price Book" on Labor or Materials (type filter chips "Labor only" / "Materials only" / "Show all"), search, a + on each row then a -/qty/+ stepper, tap the row to open the item screen (photo, SKU, category, description, quantity, Override price / Use default, Taxable, Line Total, Add item / Update item), bottom bar "N items . $X  Done". "New Item" (needs price book edit): name, SKU, description, price, cost, Labor/Material, Taxable, Add to Price Book (on), category, photo; saved items go to `POST /pricebook/items`, others are used once. Done adds the lines; an item already on the estimate (same price book id) is replaced, like Android. Lines keep item_type, SKU, image, price book id and price_overridden. Used in Standard and in each Good/Better/Best tier.
- **Bottom bar** (web 8b23618): Get Signature / Send for Sig, then Cancel / Save (was Cancel / Save Draft / Send; Send only saved). Get Signature and Send for Sig save, open the estimate (`navigate(state.open)`) and open the sign pad (GBB with no pick opens the option picker first) or the Send for Signature dialog. Web keeps Cancel (Android has the back arrow).
- **Section Subtotal** row under Labor and Materials (Android `LineItemSection`).
- **375px:** Add from Price Book no longer wraps over the section name; the unit price box shows the full number (web 4aefda0).
- **Taxable:** the item screen's switch overrides the tax rule for that one line (David: yes). See "QA#149 answers" below.
- **Web extras:** David kept all three (+ Add blank row, edit in place, ▲▼ reorder) and Android now has them too; web keeps Cancel; GBB is buttons on both. See below.
- **Discounts:** the Android-style dialog (Fixed $ / Percentage %, name, amount) is already on staging (b2e88be, 0e5ed58); production web is behind.

## QA#149 answers (David, 2026-12-16), on staging

- **Taxable switch overrides the rule for that one line** (backend b72f7fd, web 21949f0, Android f961ba7). The item screen's switch starts at what the rule gives the item (materials and parts taxed, labor per the tax area, discounts never). Changing it saves `tax_override` (true/false) on the line; left alone, no override is saved. The server (applyDocTax), web (withTax) and Android (retaxLine) all honor it; discounts are never taxed. VERIFIED on web and Android: labor On plus hinge Off gave tax $7.20, total $152.20, and both overrides saved.
- **Presentation Mode buttons** (web 21949f0): "Standard" and "Good / Better / Best" buttons replace the GBB switch, like Android. GBB shows the hint "Build separate line items per tier. Customer selects one before signing." Checked at 375px.
- **Cancel** next to Save stays on web (David: keep).
- **Lines, both apps (David 2026-12-16):** each line shows its SKU and an editable description. Web: description box under the name on every Labor / Materials line (not discounts), "SKU: x" when set, + Add blank row and ▲▼ as before (web 6b07b07). Android (7610aaf): Labor and Materials each have "+ Add" (blank row, opens ready to type) next to "Add from Price Book" on a row under the section name; each line shows description and SKU; the pencil edits name, description, quantity and price in place; up/down arrows move a line within its section. A blank row left without a name is dropped on save (both apps). Android keeps the pencil instead of always-open fields (David 2026-12-16: keep it; web can stay different until he tests in production; Android blank row, reorder and invoice extras OK). VERIFIED: made on Android (two + Add rows, one moved up, a price book hinge with its description typed, one empty row), saved; server had the moved order, descriptions and SKU, no empty row; opened on web with the same order, descriptions and SKU; web typed a description, moved a line, left an empty row and saved: server matched. TEST EST-00079, deleted after. GBB on Android also VERIFIED: two + Add rows in Tier 1, one moved up, a Materials row with its description typed while the keyboard was open (field stayed visible), an empty row: tier saved in the moved order with the description, no empty row (TEST estimate deleted). Android layout: the two Add buttons sit on their own row (3a52f4f) so neither is cut off.

## 2026-12-18 item cost in the price book picker (David: "I need to be able to see the cost when I give an estimate")
- Web `components/PricebookPicker.jsx` and Android `PricebookItemRow` / item screen: each row shows the price and, next to it, a muted "Cost $X"; the item screen shows "Cost $X · Price $Y".
- Shown only when `GET /pricebook/items` returns `cost_price`, which the server sends only to people whose "see item cost" switch is on (owners and admins by default; technicians off). Never on the customer page, PDF or emails (the picker is team-only).
- Price book add/edit: someone with the switch off can no longer set or read an item's cost (server ignores cost_price from them and leaves it out of the answer).
- Test: contract item_cost_picker_1218.

- **2026-12-19 line item card fit (web, David's iPhone Safari screenshot):** the trash can and Total box no longer poke past the card. Name, price and discount inputs may shrink (they kept Safari's wide default width before), the up/down arrows and trash keep their size, labels sit above their boxes, Qty keeps its stepper width, and Total moves under Qty and Price only when the screen is too narrow for one row (320px). Section header buttons (Add from Price Book, Add) wrap at 320px. Item inputs are 16px on phones (no iOS zoom). Delete button has aria-label "Delete item". No new actions or routes.
- **2026-12-19 "Can add or change tax" (per person, both apps), superseded the same day below:** without the switch the Tax card showed the tax read only with "Set by the office" (no Add tax / Remove / Change), the price book item screen has no Taxable switch, and a spoken "add tax" / "no tax" does nothing. The server ignores tax sent by such a person: a new estimate has no tax, an edited one keeps the tax the office set, PUT /estimates/:id/tax and POST /company/tax-areas/quick answer 403 {toggle: 'change_tax'}.
- **2026-12-19 who charges (David, both apps):** a tech who charges through the company (W2 always; 1099 team tech and roster tech when set) sees NO Tax card at all, no "Set by the office" text; the totals still show the tax. A tech who charges on his own keeps Add tax / Change / Remove. A NEW estimate starts from GET /company/tax-default?job_id=&customer_id= (the job city's area when the company's "Add tax automatically" is on and the job's money goes to the company; else no tax; a city in no area = no tax, no dialog). The server applies the same rule on POST /estimates for someone who may not set tax and stores the decision (tax_enabled / area / rate / labor).
- **2026-12-19 rename:** hints say "Settings, Tax Rules" and the button "Open Tax Rules" (the screen was Tax Areas).
