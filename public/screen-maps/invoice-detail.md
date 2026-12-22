# Screen Map, Invoice Detail

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `invoice-detail` |
| `display_name` | Invoice Detail |
| `surfaces` | android, web |
| `route_android` | `invoices/{id}` → `InvoiceDetailScreen` (InvoiceScreens.kt 305–497) |
| `route_web` | `/invoices/:id` → `InvoiceDetail` (InvoiceDetail.jsx, 783 lines) |
| `primary_actors` | office, owner, tech |
| `purpose` | The collect-the-money screen for one invoice: review line items + totals, send the invoice (with a payment link + PDF), record a payment, capture a signature, send a receipt, and manage follow-up reminders. Web does every action inline (modals); Android routes the heavy actions (sign / pay / receipt / send) to dedicated screens. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#3 (not tested: needs deploy), QA#5 (tested on web), QA#12 (not tested on Android yet (emulator sign-in pending)), QA#29 (not tested: needs a save on staging), QA#30 (not tested: needs a save on staging), QA#33 (not tested on Android yet (emulator sign-in pending)); still open: QA#6 (awaiting David's decision). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Added QA#3, 5, 6, 12, 29, 30, 33, 62, 65, 108, 109, 110 (all OPEN). charge-payment and edit-items now BROKEN; send-invoice, capture-signature, scanpay-charge, send-receipt, add-item now PARTIAL. Old UNVERIFIED notes resolved. Prior: 2026-07-11 · P2.40: inline Edit-items on the invoice detail (both platforms): per-row remove + price edit + money guard (no total below collected) + re-sign on signed edit; real-surface proven (web browser + Android emulator). Prior: 2026-07-06 · P2.1e/F5 line-item discount preservation · commit: 3e40117 |

### load_sequence
`GET /invoices/:id` returns `invoice.*` + flattened `cust_first/last/email/phone/address/city/state/zip` (JOIN customers) + `payments[]` (all rows for the invoice). Android `vm.loadInv(id)`; web `useGet('/invoices/:id')`.

### entry_points
- **Android:** Invoice list, Job Detail "View Invoice", post-payment Receipt flow `popUpTo`.
- **Web:** Invoice list, Job Detail "Add to / View Invoice", Job Detail "Send Receipt" passes `state.openReceipt` (auto-opens the receipt modal).

---

## ACTIONS

---

### `invoice-detail.back`
- **label:** Back
- **section:** top-bar
- **actors:** office, owner, tech
- **purpose:** Leave the invoice.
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
### `invoice-detail.send-invoice`
- **label:** Send Invoice (web) / "Send Invoice + Payment Link" + top-bar Send (Android)
- **section:** actions
- **actors:** office, owner
- **purpose:** Email/SMS the invoice with a hosted payment link + PDF.
- **visibility:** Web: status `draft`|`sent`. Android: `draft`|`sent` button, plus a top-bar Send icon whenever status != `paid`.
- **precondition:** Invoice has a customer.
- **confirm:** Web opens a recipient-picker modal (email/phone checkboxes + add-new + save-to-profile).
- **route_chain:** `POST /invoices/:id/send`
- **request_body:** web `invoicesApi.send(id, {emails, phones, send_email: emails.length>0, send_sms: phones.length>0})`
- **side_effects:** inserts a `payment_links` row (random token, 90-day expiry), sets `invoices.payment_link = {baseUrl}/pay/{token}`, fetches job before/after photos from `file_uploads`, generates a PDF, then sends SMS + email. (Explicit `status='sent'` UPDATE not seen in the read range, **UNVERIFIED**.)
- **end_state:** Invoice sent; payment link attached.
- **failure_modes:** the generated link path `/pay/:token` does not match any registered route I saw (`/api/payments/link/:token` is the registered one, and no web `/pay` route exists), **UNVERIFIED** whether `/pay/:token` resolves.
- **parity:** PARTIAL, same endpoint; web = inline recipient modal, Android = dedicated `InvoiceSendScreen`.
- **status:** PARTIAL (2026-12-04, QA#3, QA#6)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#3 fixed in code 2026-12-04 (not yet deployed): invoice and estimate emails format date-only values (fmtDateOnly); not tested: needs deploy. QA#6 still OPEN, awaiting David's decision. Web persists newly-typed recipients to the customer profile via `POST /customers/:id/contacts` after a successful send. Re-checked 2026-12-04: `status='sent'` IS written (invoices.js:440) and `/pay/:token` IS served (server.js:122, P2.41 #3). **QA#3 (OPEN):** the invoice email prints `invoice.due_date` raw (invoices.js:492). **QA#6 (OPEN, Low per David: only put the company name in the document number):** PDF is still `invoice-NUMBER.pdf` (invoices.js:419).

### `invoice-detail.charge-payment`
- **label:** Charge Payment (web modal) / Charge Payment (Android → options sheet)
- **section:** actions
- **actors:** office, owner, tech
- **purpose:** Record a payment against the invoice.
- **visibility:** Web: any time `status != paid`. Android: only at status `signed` (opens a sheet: "Charge on site" → PaymentScreen, "Send payment link" → InvoiceSendScreen).
- **precondition:** Invoice not fully paid.
- **confirm:** Web modal collects amount / method / notes.
- **route_chain:** web `POST /invoices/:id/payment`; Android routes to PaymentScreen (see `payments` map).
- **request_body:** web (InvoiceDetail.jsx 74–78) `{ amount: Number(paymentForm.amount), method: paymentForm.method, notes: paymentForm.notes }`
- **side_effects:** backend (invoices.js 554–604) inserts a `payments` row (`status='completed'`), recomputes `amount_paid` / `balance_due`, sets `status` = `paid` (balance ≤ 0) else `partial`, sets `payment_method` + `paid_at`, fires Joby `invoice_paid` when fully paid.
- **end_state:** Payment recorded; invoice status advances.
- **failure_modes:** none (web payload matches the handler; `reference` is optional and web omits it).
- **parity:** DIVERGENT, web records the payment inline at any unpaid status; Android exposes it only at `signed` and defers to a dedicated PaymentScreen / payment-link flow.
- **status:** BROKEN (2026-12-04, QA#29, QA#33, QA#65)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#29 fixed in code 2026-12-04 (not yet deployed): web Record button uses an arrow fn, so the overpay confirm now runs; not tested: needs a save on staging. QA#33 fixed in code 2026-12-04 (not yet deployed): Android Charge Payment shows at any unpaid status; not tested on Android yet (emulator sign-in pending). Functional both surfaces; the *when* and *how* differ. **QA#29 (OPEN, HIGH):** web Record button is `onClick={handlePayment}` (InvoiceDetail.jsx:810), so the click event becomes `confirmOverpayment` (:106), counts as true, and B's 409 overpay check is always skipped. Std: Android (InvoiceScreens.kt about :926). **QA#33 (OPEN, HIGH):** Android Charge Payment only at `signed` (InvoiceScreens.kt:504-511); draft/sent/overdue/partial invoices only get Send Payment Link. Std: web. **QA#65 (OPEN):** web methods cash/check/credit_card/ach/other (InvoiceDetail.jsx:22-28); Android Venmo/CashApp stored as `venmo`; B accepts zelle/venmo/cashapp separately. Align both to B.

### `invoice-detail.scanpay-charge`
- **label:** "📲 ScanPay QR / 🔗 ScanPay Link"
- **section:** actions
- **actors:** office, owner
- **purpose:** Collect the balance via ScanPay: show a QR to scan, or text the customer a payment link; poll until paid.
- **visibility:** web + Android, when `status != paid`. Two buttons on both surfaces.
- **precondition:** balance > 0.
- **confirm:** the QR / link dialog itself.
- **route_chain:** QR `POST /payments/scanpay-qr` → `{ qr_data_url, payment_url, order_id }`; Link `POST /payments/scanpay-link` → `{ payment_url, sms_sent, phone_used }`; both poll `GET /payments/scanpay-status/:invoiceId` (QR 3 s, Link 5 s) until `status === 'paid'`.
- **request_body:** QR `{ invoice_id, amount }`; Link `{ invoice_id, amount, customer_phone }`
- **side_effects:** creates a ScanPay order (`createScanPayInvoice` → api.scanpay.tech); Link also SMS-texts the checkout URL; on `paid`, the dialog closes and the invoice refetches.
- **end_state:** Customer pays via the ScanPay checkout URL; webhook + status polling mark the invoice paid.
- **failure_modes:** none observed.
- **parity:** MATCH, web now mirrors Android's QR/link dialogs + status polling (Phase 0 [SCANPAY-404] fix, 2026-05-31). The dead `POST /payments/scanpay/charge` button + `paymentsApi.scanpayCharge` were removed; that route never existed. The leftover `scanpayCharge` ApiService method exists on both clients but is unused.
- **status:** PARTIAL (2026-12-04, QA#33, QA#109)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#33 fixed in code 2026-12-04 (not yet deployed): Android Charge Payment shows at any unpaid status; not tested on Android yet (emulator sign-in pending). Phase 0 [SCANPAY-404] (2026-05-31): web ScanPay QR/Link UI built mirroring Android (InvoiceScreens.kt:700–766); direct-charge button removed. The working path was always QR/link, never a server-side direct charge. **Correction 2026-12-04:** Android detail shows only Send Payment Link at any unpaid status (P2.37); its QR is reachable only through Charge Payment, i.e. only at `signed` (**QA#33, OPEN**). **QA#109 (OPEN):** picking QR on Android PaymentScreen also calls the legacy `GET /invoices/:id/scanpay-qr` (`vm.loadQr`, InvoiceScreens.kt:828), which writes a fallback `/pay/invoice/:id` URL into `scanpay_qr_url` (invoices.js:880-896) that nothing serves.

### `invoice-detail.capture-signature`
- **label:** "✍️ Capture Signature"
- **section:** actions
- **actors:** office, owner, tech
- **purpose:** Capture an on-screen customer signature on the invoice.
- **visibility:** web: always. Android: signs via the dedicated `InvoiceSignScreen` ("Get Signature", status `draft`|`sent`).
- **precondition:** n/a
- **confirm:** signature pad modal (web).
- **route_chain:** `POST /invoices/:id/sign`
- **request_body:** web `invoicesApi.captureSignature(id, base64)` → `{ signature }`. Backend (invoices.js 532–535) reads `{ signature }`. Keys now match.
- **side_effects:** sets `customer_signature`, `customer_signature_date`, `status='signed'`.
- **end_state:** web → signature saved, invoice status → `signed`.
- **failure_modes:** none observed.
- **parity:** MATCH, web posts `{ signature }` inline; Android signs on a separate `InvoiceSignScreen` (`signInvoice` → `{ signature }`, CrmRepository.kt:361). Same key both surfaces.
- **status:** PARTIAL (2026-12-04, QA#108)
- **status_note:** Phase 0 [SIG] fix (2026-05-31): web now sends `{ signature }` matching backend invoices.js:534. Web invoice signing works. **QA#108 (OPEN):** web shows Capture Signature at every status, including paid (InvoiceDetail.jsx:776-785); Android only at draft|sent.

### `invoice-detail.send-receipt`
- **label:** Send Receipt / Send Partial Receipt
- **section:** actions
- **actors:** office, owner
- **purpose:** Send a paid/partial receipt (optionally with a review-request link).
- **visibility:** web: status `paid`|`partial`|`partially_paid`. Android: `paid` (if not already `receipt_sent`) and `partial`/`partially_paid`.
- **precondition:** Invoice has a customer.
- **confirm:** web recipient-picker modal (email/phone + review-request toggle + save-to-profile).
- **route_chain:** `POST /invoices/:id/send-receipt`
- **request_body:** web `invoicesApi.sendReceipt(id, {emails, phones, send_email, send_sms, send_review_request})`
- **side_effects:** backend (607+) builds a receipt SMS (`amount_paid`, invoice #, company name), optionally appends the default `review_platforms` link, and sends SMS (and email) to all recipients.
- **end_state:** Receipt sent.
- **failure_modes:** none observed.
- **parity:** PARTIAL, same endpoint; web inline modal vs Android dedicated `ReceiptScreen`.
- **status:** PARTIAL (2026-12-04, QA#108)
- **status_note:** Web auto-opens this modal when arriving from Job Detail with `state.openReceipt`. **QA#108 (OPEN):** Android hides Send Receipt once `receipt_sent` (InvoiceScreens.kt:514); web keeps showing it.

### `invoice-detail.add-item`
- **label:** Add Item
- **section:** line-items
- **actors:** office, owner, tech
- **purpose:** Append pricebook items to the invoice from the detail screen.
- **visibility:** Android: always (button under the line-items). Web Invoice Detail has no add-item control.
- **precondition:** n/a
- **confirm:** pricebook picker (activity-scoped).
- **route_chain:** Android `vm.addLineItems(id, picked)` → `PUT /invoices/:id` (line-items update). (Exact repo body **UNVERIFIED**, VM/repo not read.)
- **request_body:** UNVERIFIED (picked pricebook entries → invoice line_items)
- **side_effects:** invoice line_items + totals updated. **Money note (P2.1e/F5):** `PUT /invoices/:id` recomputes totals via `calcTotals`; the invoice-level discount is persisted only as `discount_total` (no `discount_pct` column). When line items change without an explicit `discount_pct` in the body, the backend now RE-DERIVES the prior rate from `discount_total/subtotal` and re-applies it, so adding/editing items no longer silently zeroes the discount (was: 10% on $2340 → $2700; now → $2430). Same fix on `PUT /estimates/:id`.
- **end_state:** Items added.
- **failure_modes:** none observed.
- **parity:** ANDROID-ONLY, web edits invoice items elsewhere (InvoiceForm), not on the detail screen.
- **status:** PARTIAL (2026-12-04, QA#108)
- **status_note:** Android can build up the invoice directly from the detail screen. Body read 2026-12-04 (was UNVERIFIED): `vm.addLineItems` (InvoiceScreens.kt:165+) sends name/description/quantity/unit_price/item_type/taxable/tax_rate and more, but not `sku` or `discount_pct` (**QA#108, OPEN**).

### `invoice-detail.edit-items` (P2.40)
- **label:** Edit items (pencil)
- **section:** line-items
- **actors:** office, owner, tech (gated `estimates_invoices:edit_self`)
- **purpose:** Inline-edit the invoice line items — per-row REMOVE + per-item name/qty/PRICE edit + add — with a live recomputed total, then persist. Restores the April-13 "Edit Invoice" plan (was: add-item only).
- **visibility:** BOTH platforms, when `status not in (paid, void)`. Web: `InvoiceDetail.jsx` swaps the Line Items card to an inline editor; Android: `InvoiceScreens.kt` `EditableInvoiceItemsCard` replaces the grouped item cards.
- **precondition:** invoice not paid/void.
- **confirm:** Save changes / Cancel (inline, no modal).
- **route_chain:** web `invoicesApi.update(id, { line_items })` / Android `vm.saveLineItems(id, …)` → `PUT /invoices/:id`.
- **request_body:** `{ line_items: [{ name, quantity, unit_price, item_type, total, … }] }` (full array).
- **side_effects:** recomputes subtotal/tax/discount/total + `balance_due = total - amount_paid`. **MONEY GUARD:** the new total can NEVER drop below `amount_paid` (recorded payments + applied deposit) — a 400 `{ requires_refund: true }` with a "already collected — refund/void first" message blocks it (both surfaces show it: web toast, Android snackbar; an amber floor hint shows while editing). **RE-SIGN:** editing the line items of a SIGNED invoice clears `customer_signature`, flips `status` `signed→sent`, and returns `{ requires_resign: true }` on the 200 body → web re-opens the signature pad, Android navigates to the sign screen.
- **end_state:** Items saved + totals/balance updated (or blocked with the refund message; or re-sign prompted).
- **failure_modes:** 400 `requires_refund` (total below collected); 400 paid/void invoice not editable.
- **parity:** MATCH (P2.40) — same PUT + same guard handling on both surfaces.
- **status:** OK (QA#30 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (2026-12-04, QA#30)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#30 fixed in code 2026-12-04 (not yet deployed): web Edit items keeps tax_rate, taxable, sku, image, pricebook link, discount and unit; not tested: needs a save on staging. **QA#30 (OPEN, HIGH):** web `saveEditItems` sends only name/description/quantity/unit_price/item_type/total (InvoiceDetail.jsx:158-168). B `calcTotals` reads `tax_rate` per line (invoices.js:49-62), so tax resets to $0, and sku, photo and pricebook link are lost. Std: Android (`EditItem.toApiMap`, InvoiceScreens.kt:598-610 keeps taxable/tax_rate/image_url/pricebook_id; still drops sku and discount_pct). Earlier note: P2.40 (2026-07-11): real-surface proven: web browser (recompute+persist + money-guard block + re-sign modal) + Android emulator (recompute+persist + money-guard snackbar).

### `invoice-detail.percent-discount` (David's 103)
- **status:** WORKING. **Percentage discount follows the lines (David's 103, 2026-12-14, staging):** a percentage discount keeps its percent on the line (`discount_percent`) and its dollars are worked out again from labor + materials whenever a line or price changes, up or down: live in the web builder, web invoice editor, Android builder and Android invoice editor, and on every server save (estimate edit, convert, invoice edit, Keep & Add, Replace). A fixed $ discount keeps its amount; typing over a percent row's amount makes it fixed. Older rows without the field count as a percentage when the name ends in "(N%)" (they update at their next save; until then the stored amount shows on detail screens). Server utils/discounts.js, web lib/discounts.js, Android DiscountMath.kt. Backend d716f9f, web a63c45d 60a352a 8a24f62, Android b5aba31 75e5156. Tested: API EST-00074/INV-00068 7.5% went $30 > $22.50 > $37.50 > $30 (invoice edit) > $45 (Replace), fixed $20 coupon unchanged; web builder EST-00070 -$15.00 then -$10.00 after removing a $100 part (Grand Total $285 > $190), web invoice editor INV-00066 $285 > $190; Android builder EST-00071 -$15.00 > -$10.00, Android invoice editor INV-00067 15.00 > 10.00 (not saved).

### `invoice-detail.resend` (David's 107)
- **label:** "Receipt sent" note (web: green "Receipt sent <date>"; Android: "Payment complete — receipt sent") + **Resend Receipt** + **Resend Invoice**
- **section:** actions
- **visibility:** both apps. Resend Receipt: paid or partly paid and a receipt was already sent (before that the button is Send Receipt / Send Partial Receipt, as before). Resend Invoice: any status except draft/sent (those keep Send Invoice) and void.
- **behavior:** Resend Receipt opens the SAME receipt pop-up/screen as the first send (customer phones/emails checked, add email/phone, save to profile, review link), any number of times (`POST /invoices/:id/send-receipt`). Resend Invoice opens the same Send Invoice pop-up/screen titled "Resend Invoice" (`POST /invoices/:id/send`): the full invoice, PDF with items and photos, and the one customer page link. Server (2026-12-15): a resend no longer changes the status (a paid invoice used to flip back to 'sent'); a paid-up invoice goes out with no pay link, says "paid in full", button "View Invoice", and does not fire the invoice_sent automation; void can't be sent.
- **tested (staging, TEST):** INV-00059 (paid, TEST Customer A): API resend to the test inbox only, status stayed paid, no pay link, email arrived "Here is your invoice ... paid in full". Web 390px: note + both buttons, receipt pop-up and "Resend Invoice" pop-up open (cancelled). Android emulator: note + both buttons, receipt screen and "Resend Invoice" screen open (backed out). Nothing sent to a customer. Receipt emails not reaching the inbox: fixed in 108 (below).
- **commits:** backend abade15, web a53153f, Android b0de1db.

### `invoice-detail.receipt-email-delivery` (David's 108)
- **what:** the receipt email (Send / Resend Receipt) now goes From "<Company> via UltimatePro" (same ultimatepro.pro address). Server only; both apps use it unchanged.
- **cause:** SendGrid showed every receipt DELIVERED to Gmail (no bounce, block or suppression), but Gmail put them in Spam. A/B to the test inbox (2026-12-15): receipt From "Demo Door Co" = hidden with a link added, a real PDF attached or a new subject; the same receipt From "Demo Door Co via UltimatePro" = Inbox. Invoice emails From "Demo Door Co" still reach the Inbox, so only receipts changed.
- **tested:** app receipt for INV-00059 to the test inbox only: arrived in Inbox, sender "Demo Door Co via UltimatePro". Backend f5869b0 (staging).

### `invoice-detail.record-refund` (David's 103e)
- **label:** Record Refund (outlined button; dialog "Record Refund")
- **section:** actions
- **actors:** roles with payments_refunds edit_self (own jobs) or full, and the `refunds` switch on
- **purpose:** Record money given back to the customer (cash, check, Zelle, outside card processor, or ScanPay done in the ScanPay account). A record only: nothing is sent to a processor.
- **visibility:** both apps, when amount paid > 0.
- **inputs:** amount (default = customer credit if any; up to amount paid), method, date (web date field, Android carousel date picker), note.
- **route_chain:** `POST /invoices/:id/refund {amount, method, refunded_at, note, payment_id?}`
- **side_effects:** one `payment_refunds` row per payment touched (spread newest payment first); `payments.refund_amount` raised (running total; payment `refunded` when fully refunded); invoice amount_paid lowered, balance worked out again, status paid / partial / sent by money; reconcileJobEarnings (pay and job status follow). Refunds show under Payment History as "Refund, <method>" minus lines.
- **failure_modes:** 400 over the refundable amount ("The most that can be refunded is $X."), 400 no method, 403 without the switch or on another tech's job.
- **status:** WORKING (2026-12-15, staging: INV-00069 web $80, INV-00070 Android $10)

### `invoice-detail.customer-credit` (David's Q3)
- **label:** "Customer credit, refund due $X" (orange row under Balance Due)
- **visibility:** both apps, when amount paid is more than the invoice total (items replaced after payments).
- **side_effects:** display only. No refund screen yet (proposal sent to David 2026-12-14).
- **status:** WORKING (2026-12-14, staging: INV-00069 $150 on web and Android)

### `invoice-detail.delete-invoice` (David's 103c)
- **label:** Delete Invoice (red, with a "Delete Invoice" confirm: "Delete INV-x? This cannot be undone. Its estimate can be converted to a new invoice.")
- **section:** actions
- **actors:** owner, admin (estimates_invoices full)
- **purpose:** Remove a whole unpaid invoice, so an edited estimate can be converted again into a fresh invoice.
- **visibility:** both: not paid, not partly paid, not void, amount paid 0.
- **route_chain:** `DELETE /invoices/:id`
- **side_effects:** server refuses (409) paid / partly paid / void, any money on it, or any payment record. In one transaction it frees the estimates on it (clears `needs_reconvert`, `reconvert_prev_items`, `merged_into_invoice_id`) and deletes the invoice. Before 103c the route was draft-only and no screen called it.
- **end_state:** web goes to its estimate (or the job); Android goes back.
- **parity:** MATCH.
- **status:** WORKING (2026-12-14, staging): web deleted INV-00063 then EST-00070 converted to INV-00066; Android deleted INV-00064 then EST-00071 converted to INV-00067 (both $282.50, one invoice per job). Paid INV-00061 shows no Delete button. The server refusal on a paid invoice was not called live (checked in code).

### `invoice-detail.followup-stop-resume`
- **label:** Stop Reminders / Resume Reminders
- **section:** follow-up card
- **actors:** office, owner
- **purpose:** Pause or resume automatic unpaid-invoice follow-up reminders.
- **visibility:** Web: when `followup_count != null` and not paid (Stop if not stopped, else Resume). Android: status `sent`|`overdue`.
- **precondition:** n/a
- **confirm:** modal/dialog both surfaces.
- **route_chain:** Stop `PATCH /invoices/:id/stop-followup`; Resume `PATCH /invoices/:id/reset-followup`
- **request_body:** none
- **side_effects:** toggles `followup_stopped` (reset also clears the count).
- **end_state:** Reminders paused/resumed.
- **failure_modes:** none
- **parity:** MATCH, same two PATCH endpoints on both surfaces.
- **status:** OK
- **status_note:** n/a

### `invoice-detail.qa62-totals-panel`
- **label:** Totals + payment history
- **section:** totals
- **actors:** office, owner, tech
- **purpose:** Show subtotal, tax, deposit, paid, balance, and the payment history.
- **route_chain:** `GET /invoices/:id`
- **end_state:** web shows only Total (InvoiceDetail.jsx:596-599) but has Payment History (:684-688); Android shows totals but no payment history list.
- **parity:** DIVERGENT. Both should show both.
- **status:** PARTIAL (QA#62, OPEN 2026-12-04)
- **status_note:** n/a

### `invoice-detail.qa5-due-date-early`
- **label:** Due date (web + customer portal)
- **section:** display
- **actors:** office, owner, tech, customer
- **purpose:** Show the invoice due date.
- **route_chain:** `GET /invoices/:id`
- **end_state:** shows the day before the real due date in US time zones.
- **parity:** web `formatDate` does `new Date(d)` (lib/api.js:125-127) on a date-only string (UTC midnight); used at InvoiceDetail.jsx:736. Customer portal same.
- **status:** OK (QA#5 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#5, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#5 fixed in code 2026-12-04 (not yet deployed): web formatDateOnly on InvoiceDetail and Invoices; portal fmtDay; tested on web. n/a

### `invoice-detail.qa12-due-date-iso`
- **label:** Due date (Android)
- **section:** display
- **actors:** office, owner, tech
- **purpose:** Show the invoice due date.
- **route_chain:** `GET /invoices/:id`
- **end_state:** raw ISO string (InvoiceScreens.kt:302 list, :418 detail).
- **parity:** Android-only. Web formats it (but see QA#5).
- **status:** OK (QA#12 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL (QA#12, OPEN 2026-12-04)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#12 fixed in code 2026-12-04 (not yet deployed): Android util/DateOnly.kt formatDateOnly on due dates; not tested on Android yet (emulator sign-in pending). n/a

### `invoice-detail.qa110-unpaid-filter`
- **label:** Invoices "Unpaid" filter (web list page)
- **section:** list
- **actors:** office, owner
- **purpose:** Filter the invoices list to ones still owed.
- **route_chain:** `GET /invoices?status=unpaid`
- **end_state:** B maps unpaid to `status IN ('sent','partial','overdue')` (invoices.js:108), so partially_paid, signed and draft invoices with a balance are left out.
- **parity:** list page has no atlas of its own; logged here. The estimates half (Signed) is on estimate-builder.
- **status:** BROKEN (QA#110, OPEN 2026-12-04)
- **status_note:** n/a
---

## SCREEN-LEVEL DRIFT FLAGS

- **`scanpay-charge` now uses the QR/link flow** (Phase 0 [SCANPAY-404] fix, 2026-05-31). Web has ScanPay QR + Link buttons → `POST /payments/scanpay-qr` / `/scanpay-link` + `GET /scanpay-status/:invoiceId` polling, mirroring Android. The non-existent `POST /payments/scanpay/charge` button was removed. The working path was always QR/link, never a direct charge.
- **`capture-signature` now sends `{ signature }`** (Phase 0 [SIG] fix, 2026-05-31) matching backend invoices.js:534 and Android. Web invoice signing works. (The Job-Detail signature, separate route reading `signature_url`, remains a follow-up.)
- **Structural divergence:** web does send / pay / sign / receipt **inline** (modals); Android routes each to a dedicated screen (`InvoiceSendScreen`, `PaymentScreen`, `InvoiceSignScreen`, `ReceiptScreen`).
- **`charge-payment` visibility differs:** web allows it at any unpaid status; Android only at `signed`. Still OPEN 2026-12-04 (QA#33, HIGH).
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#3 (not tested: needs deploy), QA#5 (tested on web), QA#12 (not tested on Android yet (emulator sign-in pending)), QA#29 (not tested: needs a save on staging), QA#30 (not tested: needs a save on staging), QA#33 (not tested on Android yet (emulator sign-in pending)); still open: QA#6 (awaiting David's decision).
- **QA pass 2026-12-04 (all OPEN):** broken: QA#29 (web overpay, HIGH), QA#30 (web Edit items tax reset, HIGH), QA#5 (web due date early), QA#110 (Unpaid filter). partial: QA#3, QA#6, QA#12, QA#33, QA#62, QA#65, QA#108, QA#109.
- **`add-item` is Android-only** on the detail screen; **`edit-items` (P2.40) is on BOTH** — inline remove + price edit with the money guard + re-sign, so web now edits invoice items on the detail screen (not just in InvoiceForm).
- **Notes & Terms now render (P2.17 PART 2, 2026-07-07).** Both surfaces show the invoice's `notes` and `terms` as cards after the totals: web = InvoiceDetail.jsx Notes/Terms cards; Android = InvoiceScreens.kt NOTES/TERMS CRMCards (were previously absent — only estimate detail showed them). `terms` is auto-filled from the company default on create (see company-profile atlas) and overridable per-document.
- **UNVERIFIED:** `/send` explicit `status='sent'` write (not seen in the read range); the generated payment-link path `/pay/:token` vs the registered `/api/payments/link/:token`; Android `vm.addLineItems` repo body. **Resolved 2026-12-04:** status='sent' is written (invoices.js:440); `/pay/:token` is served (server.js:122); addLineItems body read (no sku/discount_pct, QA#108).

- **QA part 1, 2026-12-05 (pushed to staging):** QA#62 (web Subtotal/Tax/Total/Deposit/Paid/Balance; Android Payment History) and QA#65 (method list = server list on both apps) fixed and VERIFIED; QA#6 invoice PDF name has the company name.

## 2026-12-11 batch (G4)
- **QA#110 FIXED (server):** Unpaid = draft, sent, signed, partial, partially_paid, overdue. VERIFIED (draft 3, signed 1, overdue 3).
- **QA#108 FIXED:** web Capture Signature only at draft/sent and Send Receipt hidden once receipt_sent (Android rules), VERIFIED on paid INV-00032 (no Capture Signature, Send Receipt shown since receipt_sent=false); Android Add Item keeps sku and discount_pct (new and existing rows; they were dropped on every add). Code check for Android.
- **QA#109 FIXED (Android):** picking ScanPay QR no longer calls the legacy GET /invoices/:id/scanpay-qr (it saved an unusable /pay/invoice URL and its result was unused); Generate QR label without an em dash.
- **QA#33:** Android Charge Payment shows for every unpaid status (code check; VERIFIED the button on an unpaid invoice). QA#3, QA#6, QA#64/QA#7/QA#15 were VERIFIED 2026-12-05.

## 2026-12-11 batch (G8)
- See estimate-builder.md "tax by job address": invoice Tax card (Add tax / Remove tax), convert inherits, added items taxed when tax is on.

## 2026-12-13 batch 1 + batch 3
- Record payment: only the company's enabled methods; "Who collected the money" (Tech / Company, plus Source when the job came from a lead source and the user has `see_job_source`; David's 102). Server: GET /invoices/:id returns `job_has_source` only with see_job_source; a `source` choice from anyone without see_job_source (or a job link) falls back to the default. Same on Android PaymentScreen and web JobDetail deposit.
- Notes editable at any time (signed or paid too), save on their own (PATCH /invoices/:id/notes), top toast, mic adds text on top.

## 2026-12-13 customer sign / pay pages show job photos (David)
- The customer pages opened from the emails (/sign/estimate/:token, /sign/invoice/:token, /pay/:token) show the job's Before Photos and After Photos (same photos as the estimate/invoice PDF), as small Cloudinary thumbnails that open the larger photo; placed at the very bottom, below everything (below the signature box on the sign pages, below the Pay button on the pay page), like the PDF; the rest of each page is unchanged (1e35ac4, David 2026-12-13). Data: job_photos {before[], after[]} on GET /api/public/estimates/:token, /api/public/invoices/:token, /api/payments/link/:token. Signing unchanged (verified: TEST invoice signed on the page).

## 2026-12-13 ONE customer page per invoice (David)
- Send invoice: the email has ONE button "View, Sign & Pay" and the text ONE link, both to /sign/invoice/:public_token (the separate "Pay Now" button and "open the invoice" link are gone). The page, top to bottom: the full invoice (logo, company, Bill To, items with pictures/descriptions/prices, totals, notes, terms), the signature box, Payment (Pay button, only when money is due AND the company has its own card account, else hidden), then Before/After photos. Pay also shows on the thank-you screen after signing. Pay = POST /api/payments/link/:token/checkout (ScanPay), token from GET /api/public/invoices/:token pay {token, amount}.
- Old links: GET /pay/:token (every pay link already sent: emails, texts, QR codes, customer portal, invoice payment_link) and /pay/invoice/:id redirect (302) to that page. The stand-alone pay page (public/pay.html) is no longer served.
- App "Send Payment Link" / "Show QR (ScanPay)" on the invoice are direct card checkouts and are unchanged.

## 2026-12-13 LIVE on production (v2.1)
- The one-page customer flow (View, Sign & Pay; old /pay links redirect) is live. Customer links start with https://api.ultimatepro.pro (production APP_BASE_URL; the Railway address still works). Seaside's card payments use the server ScanPay key through SCANPAY_ENV_COMPANY_ID; any other company needs its own card account (Settings, Payment Methods) before Pay shows.

## 2026-12-13 Add Discount on invoices (David, both apps)
- Invoice screen, web + Android: a DISCOUNTS block with "Add Discount" (the same dialog as the estimate builder: Fixed $ / Percentage %, Description, Amount, "= -$X discount" preview; a % is converted to dollars against labor + materials when added) and "name, -$X" rows with a remove X. Shown while the invoice can change: hidden on paid / void (the server also refuses: 400 "Cannot edit a paid invoice"; a partly paid invoice cannot drop below the money collected; a signed invoice must be re-signed).
- Saved exactly like an estimate discount and a converted estimate discount: one item_type "discount" line, quantity 1, unit_price = dollars, name "Description (10%)", via PUT /invoices/:id line_items. Balance due, PDF, customer page and the ScanPay amount all read the saved total.
- Summary on both apps: Subtotal (before discounts), Potential Savings, Tax, Grand Total, then deposit / paid / Balance Due.
- VERIFIED staging: web INV-00049 and Android INV-00050 ($200 labor + $100 part, + 10% + $20) both: Subtotal $300, Potential Savings -$50, Grand Total $250, Balance Due $250, same saved lines, PDF 200, customer page total $250. INV-00049 paid (TEST cash): no Add Discount on web or Android, server refuses (400). Playwright invoice-discount.spec.js.

## 2026-12-14 Tax test fixes (David, both apps, staging)
- Live tax test on staging (web + Android emulator, $100 labor + $100 part, QA Hampton Roads 6%): tax off $200, tax on with area labor off $206, labor on $212, convert keeps $212, items added later taxed by the same rule. All matched on both apps.
- FIX web Edit items: a line added with "Add item" now has a Labor / Part choice (Part = item_type material). Before, every added line was saved as labor, so with area labor off a part added this way got no tax. Re-test INV-00052 (labor off): + $50 Part taxed $3.00 (tax $9.00 -> $12.00, total $359.00 -> $412.00).
- FIX both apps: Tax card, no city, "Or a rate for this invoice only" now follows the company labor setting, same as the estimate. Before, invoices never taxed labor there. Re-test with company labor on: web INV-00054 and Android INV-00055 = $12.00 tax, $212.00 (were $206.00).
- FIX Android: the price book item screen button says "Add item" / "Update item" (it said "Add to Estimate" on invoices too). After Add Item the invoice reloads, so the customer name no longer shows "null".
- David ruled 2026-12-14 "Keep the old rule": an estimate or invoice that already has tax keeps the labor rule it was taxed with when an area switch changes (as built, both apps; Remove + Add tax picks up the new rule).

## 2026-12-14 voice to invoice
- **New action `invoice-detail.speak-items` (Speak):** web: "Speak" next to Edit items in Line Items (fits at 375px); Android: next to Edit items, and "Speak items" next to Add item while editing. Hidden on paid/void, without edit permission, or without speech recognition.
- Same "Speak the Items" box and `POST /ai/voice-lines` (doc_type invoice) as estimates. The draft goes **into the item editor** (opens it if needed); nothing is saved until **Save changes** (so the usual re-sign and money-collected rules apply).
- "Check this" lines (not in the price book) and a discount that still needs an amount are rows with an empty price; Save changes is blocked until they have one.
- After a successful Save changes: spoken notes are added on top of the invoice notes, and "add tax" / "no tax" run the Tax card's Add tax / Remove tax. Cancel drops them.

## 2026-12-14 voice gaps fixed (staging)
- **Spoken percent discount converts once priced (both apps):** if a line still needs a price, the "Discount (N%)" row waits as "Check this"; as soon as every line has a price it fills in dollars on all labor + materials (same base as Add Discount). Typing a price into that row yourself makes it a fixed amount. Any typed price clears "Check this" (web rule, now on Android too).
- **Web New Invoice (`/invoices/new`, InvoiceForm.jsx) has a Speak button** next to Pricebook / Add, same dialog and rules as invoice detail: lines, "Check this" + Save block, % conversion, notes on top; spoken "add tax" / "no tax" runs on the saved invoice when it opens. Lines now keep item type, taxable flag, SKU and price-book link when created. Android has no New Invoice form (it makes a draft and opens detail, where Speak already is).
- VERIFIED: web Playwright (New Invoice: 10% + 5% became $15 / $7.50 after pricing, tax QA Hampton Roads 6% applied; detail: 5% became $8.50); Android emulator staging INV-00052 (5% → $21.00 on $420, saved).

## 2026-12-15 David's 110: terms from the billing agreement (backend only)
- A new invoice (and one made from an estimate) for a customer with a signed agreement gets the agreement's terms and due date (company-tz today + N days) when none was given. Reminders email the customer 3 days before, on the due day and every 7 days overdue ("View & Pay Invoice"), with an in-app notice to the company; the old follow-ups skip these customers. Paid in full → "Business account paid" notice. No screen change.
- Customer portal (server page /portal/:token): Your Account (Balance, Past due, agreement View), open invoices with View Invoice, Payment History, Paid Invoices, Service History with photos. VERIFIED staging Playwright.

## QA#149 (2026-12-16): Add Item like Android (staging)

- **Add Item** button next to Edit items (web 1775a01): shown when not editing, the invoice is not paid or void, and the user can edit estimates/invoices. Opens the shared price book picker (all items, + / stepper, item screen, New Item); Done appends the picked lines and saves through `PUT /invoices/:id {line_items}` (same call as Edit items), keeping item_type, SKU, image, price book id and price_overridden. Android: InvoiceViewModel.addLineItems, same PUT. VERIFIED on staging with TEST draft INV-00079 (QA Hinge added as material, $80 to $105, then put back).
- **New Invoice form** (InvoiceForm.jsx) uses the same picker (replaced the old search list) and now also sent image_url. Later replaced: New Invoice now works like Android (see QA#149 answers below); InvoiceForm.jsx removed.

## QA#149 answers (David, 2026-12-16), on staging

- **New Invoice like Android** (web 21949f0): the Invoices list New button opens Select Customer (search, + New Customer, list). Picking a customer makes a draft (`POST /invoices {customer_id}`) and opens it here; Add Item fills it. The old New Invoice form (InvoiceForm.jsx) is removed and `/invoices/new` opens the picker. Terms and due date are set on the draft, not up front (same as Android). VERIFIED: one draft per pick, Back makes no second draft.
- **Taxable override per line:** Add Item and Edit items keep `tax_override`; the server taxes that line by it (see estimate-builder.md). VERIFIED on web INV-00079 and Android INV-00065 (labor switched On was taxed), both restored.
- **Android Select Customer sheet** (Android d50264f, QA#150): + New Customer fields now stay above the keyboard.
- **Edit items, both apps (David 2026-12-16):** each line (not discounts) has an editable Description box and shows "SKU: x"; ▲▼ (web) / up-down arrows (Android) move a line up or down in the list; Add item (blank row) as before. Web 6b07b07, Android 7610aaf. VERIFIED on TEST INV-00079 (lines backed up first): web typed a description on the hinge and moved it to the top, saved, server matched; same on Android; restored to $80, one line.

## 2026-12-17 Line Items header wraps on phones (staging)

- The Line Items header row (title plus Add Item / Edit items buttons) now wraps instead of pushing the page wider than 375px. Layout only; buttons, routes and visibility unchanged. Found by the web E2E mobile check, VERIFIED 53/53.

## 2026-12-18 item cost in the price book picker (David: "I need to be able to see the cost when I give an estimate")
- Web `components/PricebookPicker.jsx` and Android `PricebookItemRow` / item screen: each row shows the price and, next to it, a muted "Cost $X"; the item screen shows "Cost $X · Price $Y".
- Shown only when `GET /pricebook/items` returns `cost_price`, which the server sends only to people whose "see item cost" switch is on (owners and admins by default; technicians off). Never on the customer page, PDF or emails (the picker is team-only).
- Price book add/edit: someone with the switch off can no longer set or read an item's cost (server ignores cost_price from them and leaves it out of the answer).
- Test: contract item_cost_picker_1218.

- **2026-12-19 "Can add or change tax" (per person, both apps), superseded the same day below:** without the switch the invoice Tax card was read only ("Set by the office", no Add tax / Remove tax), spoken tax does nothing, the picker has no Taxable switch. Server: a new invoice has no tax (one from an estimate keeps the estimate's tax), an edited one keeps its tax, PUT /invoices/:id/tax answers 403 {toggle: 'change_tax'}.
- **2026-12-19 who charges (David, both apps):** a tech who charges through the company sees NO Tax card (no "Set by the office"). POST /invoices stores the tax decision: from an estimate a locked person gets the estimate's tax; a new invoice (also blank, from Job detail "Add to invoice") gets the company's automatic tax (job city's area, "Add tax automatically" on, company-money job) unless someone allowed sent their own line tax. Someone allowed keeps each line's own Taxable choice; the office can still Remove tax.
- **2026-12-19 rename:** the Set tax rate hint says "added to Settings, Tax Rules" (the screen was Tax Areas).

## 2026-12-22 David: deposit after the invoice, due on completion, balance in the subject
- **Deposit recorded after the invoice exists** (estimate signed, invoice made, then Collect Deposit): the deposit now comes off that invoice once (amount paid, "Deposit paid" line, balance due, status partially paid). Before, the invoice kept the full amount due (prod INV-00175, corrected by hand with David's yes). Backend only: `autoConvertOnDepositPaid` -> `applyDepositToInvoice`. VERIFIED staging: web EST-00111 -> INV-00100 ($581.50 off $1,163), Android EST-00112 -> INV-00101 ("Deposit paid -$300.00" on $1,000).
- **Due date = the job's completion day** (job's time zone, then the company's). No 30-day default. An invoice made before the job is done has no due date: web and Android show "Due: On completion", as do the PDF, the email, the customer page and the portal. Completing the job (Complete, status change to completed, manual close) fills in the day for that job's invoices that have none. Kept: a due date given by hand, and a signed billing agreement's due date (David's 110). Default terms text with no company default is now "Due on completion" (was "Net 30"). Existing invoices keep their dates.
- What runs off the due date: the hourly "overdue" label (now the day after completion instead of 30 days later). Customer reminder texts/emails are counted from when the invoice was made, not the due date, so they do not start sooner. Billing-agreement reminders unchanged.
- **Invoice email subject and text** show the balance due: "Invoice #N from Co: $X due"; the text says "$X due (total $T, $P already paid)" when something was paid.
