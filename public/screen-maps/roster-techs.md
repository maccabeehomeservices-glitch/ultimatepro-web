# Screen Map, Roster Technicians

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `roster-techs` |
| `display_name` | Roster Technicians |
| `surfaces` | android, web |
| `route_android` | `RosterTechsScreen` + `RosterTechsViewModel` (RosterTechsScreen.kt), titled "Technicians" |
| `route_web` | `/settings/technicians` → `RosterTechs` (RosterTechs.jsx, 118 lines) |
| `manages_table` | `roster_techs` (field techs **without** app logins, distinct from `users`) |
| `primary_actors` | owner, admin |
| `purpose` | A lightweight CRUD for field technicians who don't have app accounts: name, phone, email, commission %, and CC-fee %. These can be assigned to jobs (`jobs.assigned_roster_tech_id`) and feed the profit/payroll engines. A clean, well-matched screen on both surfaces. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#47 (not tested: needs a save on staging). Prior: 2026-12-04 · re-verified vs staging code (QA pass): QA#47 added (Android % whole numbers only; edit broken, create + list partial). DDL flag fixed (migrations.js:294); gating now requirePermission + regex. Prior: 2026-05-31 · Stage-1 read-only audit · commit: 6147cd1 |

### load_sequence
Both: `GET /roster-techs` → `SELECT * FROM roster_techs WHERE company_id = $1 AND is_active = true ORDER BY name` (bare array).

### gating
`GET /roster-techs` = any authenticated user. **Create / update / delete each inline-check `req.userRole.match(/owner|admin/)` → 403** for manager/technician/dispatcher.

### entry_points
- Web: Settings → "Roster Technicians" (`/settings/technicians`).
- Android: "More" → Business → "Technicians".

---

## ACTIONS

---

### `roster-techs.list`
- **label:** List roster techs
## UPDATE 2026-12-16: card fee per person

### `roster-techs.fee-overrides`
- **label:** "Card fee for this tech (blank uses the company fee)": one field per payment method, "<Method> % (company X%)", in the Add/Edit dialog on both apps.
- **route_chain:** `POST/PUT /roster-techs` take `fee_overrides` {method_key: pct}; PUT without the key keeps the old map; 0 to 20%, else 400.
- **label:** a blank field shows what it really charges: "(company X%)", or "(CC Fee X%)" on card methods when the company fee is 0 and the tech has the old CC Fee % (web 9f2af69, Android f8e8cfa). Checked Android at 1080x2340 and Fold7 unfolded 1968x2184; web 390px and 884px.
- **math:** person value (0 counts) wins; else the company method fee; else the old single CC Fee % on card methods when the company fee is 0 (unchanged, field kept).
- **commits:** backend 35269de (migration 0072_person_fee_overrides: users.fee_overrides + roster_techs.fee_overrides, JSONB {method_key: pct}); web a391bd2 0b9e32d 0d5b2d7; Android 6752e0a 4091bd8.
- **tested 2026-12-16 staging:** web TEST Roster Offer Card 4.5 saved ({"credit_card":4.5}); Android same, reopened showing 4.5 (clears done through the API); real job path (simulator with job_id) JOB-00032 $500 card, TEST Roster Tech (Claude compare): old 3% CC fee gives fee $15, tech $154; person 5% gives fee $25, tech $150; restored to {} after each.

- **section:** list
- **actors:** owner, admin
- **purpose:** Show active roster technicians with commission/CC-fee.
- **visibility:** on open.
- **route_chain:** `GET /roster-techs` (active only, ordered by name)
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Tech cards (name, phone·email, commission% · CC-fee%).
- **failure_modes:** none.
- **parity:** MATCH, web `useGet('/roster-techs')` (`data?.techs || data?.technicians || data` → bare array); Android `repo.getRosterTechs()`. Same fields shown.
- **status:** OK (QA#47 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#47 fixed in code 2026-12-04 (not yet deployed): Android % fields accept decimals; not tested: needs a save on staging. QA#47 (OPEN, 2026-12-04): Android card shows the % with toInt() (RosterTechsScreen.kt:164,166), so 37.5% reads 37%. Columns are NUMERIC(5,2) (migrations.js:303-304). Deactivated techs are excluded server-side (`is_active = true`), so neither surface shows them.

### `roster-techs.create`
- **label:** Add technician
- **section:** write
- **actors:** owner, admin
- **purpose:** Add a roster tech.
- **visibility:** "Add" (web) / FAB (Android).
- **precondition:** owner/admin; name non-blank.
- **confirm:** n/a
- **route_chain:** `POST /roster-techs` → `INSERT INTO roster_techs (company_id, name, phone, email, commission_pct, cc_fee_pct)`
- **request_body:** `{name, phone, email, commission_pct, cc_fee_pct}` (web coerces the two pcts with `Number(...)||0`; Android sends Doubles)
- **side_effects:** inserts a `roster_techs` row.
- **end_state:** New tech in list.
- **failure_modes:** 400 if name missing; **403 if not owner/admin**.
- **parity:** MATCH, same endpoint + same body keys. Validation: both require a name client-side; backend also requires `name`.
- **status:** OK (QA#47 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#47 fixed in code 2026-12-04 (not yet deployed): Android % fields accept decimals; not tested: needs a save on staging. QA#47 (OPEN, 2026-12-04): Android % fields are whole-number steppers (RosterTechsScreen.kt:235-236), so a decimal % can't be entered on Android. Std: web.
### `roster-techs.edit`
- **label:** Edit technician
- **section:** write
- **actors:** owner, admin
- **purpose:** Update a roster tech's fields.
- **visibility:** edit icon per row.
- **precondition:** owner/admin.
- **confirm:** n/a
- **route_chain:** `PUT /roster-techs/:id` → COALESCE update of name, phone, email, commission_pct, cc_fee_pct, is_active
- **request_body:** `{name, phone, email, commission_pct, cc_fee_pct}`
- **side_effects:** updates the row.
- **end_state:** Updated card.
- **failure_modes:** 403 if not owner/admin; 404 if not found.
- **parity:** MATCH, same endpoint + body keys on both.
- **status:** OK (QA#47 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#47 fixed in code 2026-12-04 (not yet deployed): Android % fields accept decimals; not tested: needs a save on staging. QA#47 (OPEN, 2026-12-04): Android loads commission_pct/cc_fee_pct with toInt() (RosterTechsScreen.kt:235-236), so editing a 37.5% tech and saving writes 37. Card also shows toInt() (:164,166). Std: web.
### `roster-techs.delete`
- **label:** Delete technician
- **section:** write
- **actors:** owner, admin
- **purpose:** Remove a roster tech and unassign them from open jobs.
- **visibility:** trash icon per row.
- **precondition:** owner/admin.
- **confirm:** confirm modal/dialog.
- **route_chain:** `DELETE /roster-techs/:id` → `UPDATE roster_techs SET is_active = false` **+** `UPDATE jobs SET assigned_roster_tech_id = NULL` for that tech's non-completed/cancelled/deleted jobs
- **request_body:** n/a
- **side_effects:** soft delete (`is_active=false`) **and** unassigns the tech from open jobs.
- **end_state:** Tech removed from the (active) list.
- **failure_modes:** 403 if not owner/admin.
- **parity:** MATCH, both call `DELETE /roster-techs/:id`. Android's dialog accurately says "removed and unassigned from any open jobs"; web says "This cannot be undone" (it's a soft delete, but the job-unassign is real).
- **status:** OK
- **status_note:** Soft delete + job-unassign is a genuine side effect, worth the confirm step on both.

### `roster-techs.back`
- **label:** Back
- **section:** nav
- **actors:** owner, admin
- **purpose:** Return to Settings.
- **visibility:** top-left.
- **route_chain:** web `navigate('/settings')`; Android `onBack`
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** Settings landing.
- **failure_modes:** none.
- **parity:** MATCH.
- **status:** OK
- **status_note:** n/a
---

## SCREEN-LEVEL DRIFT FLAGS

- **FIXED (2026-12-04): DDL now in `db/migrations.js:294-309` (0016_roster_techs).** Original: **`roster_techs` table DDL is not in committed SQL.** The table is used across `roster-techs.js`, `jobs.js`, `payroll.js`, `profit.js`, `reports.js`, and `cron.js`, but no `CREATE TABLE roster_techs` exists in `db/schema.sql` or any `db/migrate_*.sql`. **UNVERIFIED** column types/constraints; the columns `name, phone, email, commission_pct, cc_fee_pct, is_active, company_id` are nonetheless used consistently by the handler and both clients.
- **Still OPEN (2026-12-04): input bounds differ** (web RosterTechs.jsx:107-108 no min/max). QA#47: Android is whole numbers only. Android uses steppers clamped to commission 0–100 % and CC-fee 0–10 %; web uses free `type="number"` inputs (no min/max), so web could submit out-of-range or negative percentages (the backend stores whatever is sent).
- **CC-fee % is roster-only.** Unlike `users` (which has `commission_pct` but no `cc_fee_pct`), roster techs carry a `cc_fee_pct`, this screen is the only place it's edited.
- **Title mismatch:** web "Roster Technicians" vs Android "Technicians" (cosmetic). Both manage the same `roster_techs` table.
- **PARTLY FIXED (2026-12-04): writes also use `requirePermission('team_settings','full')`** (roster-techs.js:17,32,53); regex check remains. Original: **Gating is inline regex** (`req.userRole.match(/owner|admin/)`), not the shared `ownerOrAdmin` middleware used elsewhere, behaviourally equivalent here, but a different pattern.

## 2026-12-11 batch (G6)
- **% bounds FIXED (web):** commission clamped 0-100 and CC fee 0-10 on save, same caps as Android.

## 2026-12-13 permissions build (David, batch 2)
- New fields (migration 0052): notify_method sms|email|both, offer_mode accept_first|auto_accept, link_perms {job_history, customer_history, refunds} (all off by default), map_color. Add/Edit/Delete need the **invite_team** switch (no role-name checks any more).
- 2026-12-18 (3): under Send jobs by, a read-only line "Reminder before each job: 30 min before, by Text. Change the time in Settings > Notifications." (Off when the company time is Off), web testid roster-reminder-line, Android testTag roster-reminder-line.
- web/android dialog: Send jobs by Text/Email/Both; "Jobs need Accept/Reject first" or "Auto-accept jobs"; "Their job link can also" switches; Always on / Never shown note; map color. Selected option shows a check mark.
- **Offer flow** (utils/job-offers.js, ONE offer system, also for auto dispatch item 84): POST /roster-techs/notify-tech (now jobs full, so dispatchers can send) to a roster tech → accept_first: short preview text, no customer details ("<Company> wants to send you a job: <type>, <day time>, <zip>. Job <n>. Reply ACCEPT <n> or REJECT <n>."); email-only techs get Accept/Reject buttons (/offer/:token/accept|reject, confirm page). Reply read by both Twilio inbound webhooks (only ACCEPT/REJECT words; unclear → help text; the text still lands in the SMS inbox). ACCEPT → full job text + short private link /j/<token>. REJECT → job unassigned, office notified. auto_accept → full text + link at once. Failed send → offer "failed", job unassigned. Optional expiry: companies.offer_expiry_minutes (cron every minute).
- **Private job link** /j/<token> (web page pages/JobLink.jsx; server gate utils/job-link-gate.js): signs in for that one job only, same routes and records as the apps; on the way, arrived, completed, notes, photos, parts, estimates/invoices from the price book (price editable), collect payment, send receipt; extras per link_perms. Never: job source, cost, profit, other jobs, customer list (GET /customers/:id closed), reports, team, settings. Stops when reassigned, 14 days after completion, or turned off; every change logged in job history under the tech's name.
- **2026-12-14 Close job on the link (David item 101)**: "Completed" is now **Close job** (and a completed job with nothing paid shows **Report what you charged**). Step 1 "what you sold": price book items or **Add your own item** (name, Labor or Part, price; also in New estimate / New invoice), qty and price editable, **Add tax** switch = the company area for the job city (parts always, labor per area; outside every area he types the rate; never adds an area). Next saves ONE invoice (reopening reuses the unpaid invoice, so no double charge). Step 2 "payment": Subtotal/Tax/Total, Paid / Not paid yet, **Who got the money? Me (my own system) / The company**, method, amount (prefilled with the total), then Close job = POST /invoices/:id/payment {collected_by} + POST /jobs/:id/complete. Same routes and records as the office. Rule change (David 101 over item 90): a card the tech says he charged on his own system counts as collected by the tech; a card with no answer, ScanPay and payment links stay company. Parts stay in the Parts card (I paid / Company paid). Before this: Completed closed the job with nothing reported ($0 gross, $0 split) unless he had made an invoice and tapped Collect payment, there was no own item, no tax and no "who got the money" (cards always counted as company). VERIFIED on staging at 390px: JOB-00063 labor $300 + part $200 (own items), tax 6% QA Hampton Roads on the part $12, total $512, card by "Me", tech part $80 -> roster report CC (Tech) $512, cut $172.80 (40% of 432), parts back $80, balance +$259.20 (tech owes); JOB-00064 labor $150 cash by "The company" -> cut $60, balance -$60. Office web job detail + Tech Balance Sheet, Android job detail (completed, part $80 Tech pays). FOLLOW-UP same day (David): (1) UPDATED LATER 2026-12-14 (David): "Me (my own system)" asks **Cash / Card** again, for information only: both record collected by the tech (method cash or credit_card, note "Collected by the technician on his own system"); Card plus a "Fees" part tells the office he charged on his own card. On a roster tech's job money he collected carries NO company card fee (utils/profit.js gatherSplitInputs). The company's fee (method fee %, or the roster profile CC fee % for cards) applies only to money the company collected. (2) His own fees: a part named "Fees", I paid (hint on the Parts card and on the payment step); deducted and paid back like any tech part. (3) After Close job with a payment, **Send Receipt** opens: the office's flow (on-file email/phones ticked, Add email / Add phone, "Include review request link"), POST /invoices/:id/send-receipt (gate now passes the recipients for send-receipt only; send/sign/payment still on-file only). The Send receipt button on each paid invoice opens the same screen. VERIFIED (TEST Roster Offer CC fee set to 3% for the test, then back to 0): JOB-00065 own item $400 "Me" + Fees part $12 -> fees $0, cut $155.20, balance +$232.80; JOB-00066 $100 card "The company" -> fees $3.00, cut $38.80, balance -$38.80. Receipt for INV-00059 sent only to the UltimatePro Gmail with the review request (invoice receipt_sent true). VERIFIED Me + Card: JOB-00067 own item $400, Card by "Me", Fees part $12, roster CC fee 3% for the test (then back to 0) -> payment credit_card collected by tech, fees $0, cut $155.20, balance +$232.80.
- **2026-12-14 Tax in the split (David item 97)**: roster tech Add/Edit has **Tax in the split: Company setting / Take tax off / Keep tax in** (roster_techs.split_tax company|off|in, default company). See settings Tax Areas for the company switch.
- Verified on staging with TEST roster tech "TEST Roster Offer" (+15550001111, fake) on JOB-00033: offer, help reply, ACCEPT, link scope (other job/list/reports/company 403, cancel 403), notes via link seen by the office, revoke 401, REJECT, auto-accept.

## 2026-12-14 job link on a partner job (staging)
- **Fixed:** a job another company sent to us (e.g. Reliable → Seaside) could not be sent to OUR roster tech: notify-tech / Resend / Turn link off and the offer code looked only at the job's owner and answered "Job not found". Now the offering company may be the owner or the receiver; the offer text uses the offering company's name and the link is tied to the tech's company. Partner limits still apply to what the link may change on a received job (same as that company's own staff).
- The link page (`/j/<token>`) sends only the link token, never the browser's sign-in: VERIFIED on staging at 390px signed out, signed in to the same company, and after Sign Out. Signed in to a different company could not be tried (one test account on staging); the code path is the same token-only call.
- **2026-12-14 tap to answer + Y/N (David)**: the offer text now ends "Job <n>. Tap to answer: <web>/o/<token> or reply Y or N." Page /o/:token (web pages/OfferAnswer.jsx; API GET/POST /api/offer-answer/:token, no login, rate limited): company, job type, time, zip, job number only (never the customer), big Reject / Accept (Reject asks once). Accept = same as replying Y (full job text + /j/ link sent, office sees Accepted, history "by tap"), then opens the job page (/j/<token>) at once (David 2026-12-14; the full job text + link still go out so he keeps them). Tap Reject shows "Job rejected" only. VERIFIED: JOB-00059 re-offered, tap Accept landed on its /j/ page, "Job 59 from Demo Door Co" full email arrived. Answered, expired, taken back, or taken by someone else: the page says so. Text replies: Y / N / yes / no / ok / okay / yep / nope / accept / reject (any case) with no job number answer the tech's LAST offer (never "Which job?"); if that offer is closed the reply says so. ACCEPT 234 / REJECT 234 still work. A plain ok/no with no open offer goes to the normal SMS inbox. Email offers keep their Accept/Reject buttons. Auto-dispatch team-member texts carry the same tap link. VERIFIED on staging (TEST Roster Offer, offers by email to the UltimatePro Gmail, replies faked from the 555 number): JOB-00059 ignored then rejected by tap, JOB-00060 accepted by "yes" while 59 was still open, JOB-00061 accepted by tap, "N" after that answered "Your last job offer (job 60) is closed"; office web Accepted/Rejected; Android JOB-00059 "Rejected by TEST Roster Offer".

## 2026-12-16 David's answer 3 (web + Android)
- Edit Technician: "With a fixed $ on a job, add commission on top" (default on), `PUT /roster-techs/:id {fixed_add_commission}`. VERIFIED Android save on TEST Roster Offer (off then restored on).

## 2026-12-16 David: deduct parts / card fees switches, who has them
- Roster techs have no deduct switch: parts and card fees always come off before their % (split.js 'roster' ignores deduct_parts / deduct_fees). See payroll.md.

## 2026-12-18 roster tech report link + "I paid with Zelle" (David)
- Each roster tech has one standing link, `/rr/<64 hex>` (web RosterPayPage.jsx, no login). The office gets it on the roster pay statement: **Report link** (web RosterReport, Android By Tech > roster > Report link): Copy, Share, or **Make a new link** (the old one stops). Kept in addition to Export and Send Report. Needs Reports view + Financial reports (same as the statement).
- The tech's page: period chips This Week (default, Monday to Sunday), Last Week, Today, Yesterday, This Month, Last Month, Custom (Monday-first date picker). Shows jobs with Paid / Unpaid / Pending, Jobs, Sales, Your pay, and "You owe <company>" / "<company> owes you" for unpaid jobs of the period. No job source, address, pay breakdown or company share (fields are whitelisted in utils/roster-pay.js publicReport).
- When the tech owes money and the company set up Zelle (Payment Methods): the company's Zelle QR, name and email or phone, the amount, and **I paid with Zelle** (confirm dialog, optional note). It files a PENDING claim for that period's unpaid jobs (amount and jobs snapshotted). Tapping again gives the same claim. Jobs show Pending on the page and "Pending (Zelle)" on the office statement (no paid switch while pending).
- The office sees "Zelle payment pending: $X" on the statement, with **Confirm** (marks those jobs paid, same paid mark as the per-job switch) and **Reject** (optional reason the tech sees; jobs stay unpaid). Both need Accounting earnings full + Approve payout. The alert (type roster_payment, push by default) is only a heads-up.
- The link stops for an inactive roster tech (410). Backend routes/roster-pay.js, utils/roster-pay.js, migration 0078. Tests: backend roster_pay_link_1218 (7), web e2e roster-pay-link.spec.js (4), Maestro roster_pay_office.yaml.

## 2026-12-18 batch 2 (David) - staging
- **Roster statement** (web /reports/roster/:id, Android By Tech > roster): shared period chips (Today, This Week, Last Week, This Month, Last Month, YTD, Custom); **Changes after paid** card (`carried-card`, from `carried` on GET /reports/roster/:id: ticket, customer, reason such as "Refund $20.00 (note)", +/- amount, total "Carried to the next pay"); balance says "Tech owes the company $X" / "Company owes the tech $X"; the Paid switch shows the server's 409 while a job is in a pending Zelle payment.
- **The /rr page** (web RosterPayPage.jsx, also for 1099 team members, `tech.kind` roster|team): chips Today, Yesterday, This Week (default, Monday to Sunday), Last Week, This Month, Last Month, YTD, Custom. Balance with direction: "You owe $X" / "The company owes you $X" / "All settled", with the parts: "Unpaid jobs in these dates" (summary.period_unpaid) and "Changes after paid" (summary.carried); amount to pay = unpaid_balance (both together). **Changes after paid** card (`rr-carried`): "These jobs changed after they were paid (for example a refund). The change is added to this pay." **Download PDF** (`rr-pdf`): a plain link to GET /api/public/roster-pay/:token/pdf?from=&to= for the dates shown (no login). Zelle box only when the tech owes (server sends zelle null otherwise).
- **Manual close** (job-detail.md): the office can close a roster tech's job by hand from the job card (Charge Payment with no invoice, or Close by hand); the amounts go to the roster statement like a normal close.
- Verified (web, staging): CTEST roster tech, job closed by hand $200, marked paid, $20 refund: roster statement Changes after paid "JOB-00138, CTEST-W Close, Refund $20.00, +$8.00", /rr YTD "You owe $8.00" with the same line, PDF link 200 application/pdf.

- 2026-12-19: the /rr Zelle box lists each filled line (Zelle email, Zelle phone, Zelle tag) plus the QR; empty ones are not shown. Zelle counts as set up when any of email, phone, tag or QR is filled.
- **2026-12-19 who charges (David, both apps):** new switch **"Charges through the company"** above "Their job link can also", with the line under it (same wording as the team member switch). Stored as link_perms.change_tax (false = through the company). Default: off (a roster tech charges on his own and sets his own tax on his job link). On: his job link has no Add tax, the company's tax applies (GET /job-link/info can.change_tax).

## 2026-12-23 David: closed-job pay fix (staging only)
- Roster tech job link: no close date field; it closes today and a re-close keeps the original date.
- A job moved to or from a roster tech follows the same rules as a team member: pay at the new person's rate, unpaid; a roster tech already paid gets a "Job moved to NAME, JOB-x" line on their pay link / statement (Changes after paid).
