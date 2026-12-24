# Screen Map, Complete Job

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `complete-job` |
| `display_name` | Complete Job |
| `surfaces` | android, web |
| `route_android` | `jobs/{jobId}/complete` → `CompleteJobScreen` (JobScreens.kt 2974–3192), dedicated screen |
| `route_web` | inline Complete modal in `JobDetail` (JobDetail.jsx ~1495–1605); partner-split form + live calc render when `agreement_id != null` |
| `primary_actors` | tech-user (submit), owner (review/confirm) |
| `purpose` | The money spine's terminal action. Locks the job outcome, runs profit allocation, and writes earnings. For partner jobs it captures the parts/CC inputs that drive the sender/receiver split and routes the result through a confirm step. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#40 (web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending)), QA#43 (web build OK, not click-tested yet). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Added QA#40, QA#43, QA#66, QA#73, QA#105 (all OPEN). Confirm Completion downgraded to BROKEN (no UI on web, wrong sender test on Android). Prior: 2026-07-06 · P2.1i: COMMISSION ONLY ON COLLECTED MONEY, full-payment-gated, enforced CONSISTENTLY. Removed the last uncollected-credit path — the legacy `POST /jobs/:id/status` handler called `calculateTechEarnings` on completion regardless of paid status (collected-gross but NOT fullyPaid-gated → wrote partial commission on a partially-collected job); that call + the dead helper are deleted. Earnings now flow EXCLUSIVELY through the collection-gated engine: `saveJobEarnings` via `/complete` (fullyPaid gate: balance 0 → completed+earnings, else holding+none) + `reconcileJobEarnings` (payment/refund events), both computing gross from `getJobGross()`. All display endpoints (/reports/earnings, /payroll/*) read `tech_earnings` so both platforms inherit the rule. Contract tests: unpaid complete → holding + zero earnings in reports+payroll; pay-full → earnings once, $400 to the cent; /status-completed on a partial-pay job → no earnings. Prior: 2026-06-06 · backend c845415 · Pending-review earnings gate (role-based v1, forward-compatible seam). Opt-in `companies.settings.require_earnings_review`: when ON, a NON-owner/admin completer's earnings are HELD (`jobs.review_status='pending_review'`) until an approver releases them via `POST /jobs/:id/approve-earnings`; owner/admin completers and gate-OFF auto-approve (earnings fire as today). Both earnings fire-points gate on `review_status` (jobs.js /complete + profit.js reconcile, the leak). Authority centralized in `canApproveEarnings(user, job)` (owner/admin today; SEAM for the future per-actor `approve_earnings` permission). Gated earnings date to approval/write day. Prior: 2026-06-01 backend 2269f85 · Commit A + B: earnings = real collected money. A: gross unified to getJobGross (summed completed payments, net of refunds); /complete branches fully-paid→completed+earnings vs balance→holding+no-earnings. B: reconcileJobEarnings payment-event trigger (payment/refund/ScanPay) auto-settles holding jobs on clear-day + refund clawback + ScanPay earnings-gap fixed. |

### load_sequence
Android: dedicated screen loads job summary + (partner jobs) builds a live split calculator. Job Detail's completion banner separately calls `GET /jobs/:id/completion`. Web: modal opens; for partner jobs it renders the same parts/CC form + a live split calculator using the already-loaded `jobInvoice.total` as gross (mirrors Android's `getInvoices().firstOrNull()`). Web still never calls `GET /completion`.

### entry_points
- **Android:** Job Detail status sheet "completed" → `onComplete()` navigates to `CompleteJobScreen` (never hits `/status?completed`).
- **Web:** Job Detail "Completed" button → opens the inline modal. Web's Status modal "Completed" now also routes here (opens the Complete modal) instead of `POST /status`, mirroring Android.

---

## ACTIONS

---

### `complete-job.submit`
- **label:** Complete Job & Submit Split / Mark as Complete / Complete Job (web)
- **section:** submit
- **actors:** tech-user, owner
- **purpose:** Lock the job, run profit allocation, write earnings.
- **visibility:** always
- **precondition:** Backend runs the >100% profit guard first; over-allocation blocks (HTTP 400).
- **confirm:** n/a
- **route_chain:** `POST /jobs/:id/complete`
- **request_body:** **partner job (both surfaces):** `{parts_paid_by, parts_amount, payment_collected_by, cc_fee_amount, cc_fee_paid_by, notes?}` (parts_amount 0 when "none", cc_fee_amount 0 when toggle off). **non-partner (both surfaces):** `{notes?}` only. Web now builds the same body as Android (Phase 1); the dead `payment_method` was removed.
- **side_effects:** `profit-calc`, `update-record` (`job_completion_details` upsert, status `pending`, always, persists the parts/CC inputs), `status-change` (→ `completed` if fully paid, else `holding`), `review-stamp` (`jobs.review_status` set on BOTH branches: `pending_review` when the gate holds, else `approved`), and **only when fully paid AND approved:** `earnings-write` (`tech_earnings`, user XOR roster), `reimbursement-write` (if tech_reimbursement>0); `commission-resolve` always runs when fully paid (even if earnings are held). `actual_end` set in both cases.
- **end_state:** **Branches on the invoice balance (Commit A, 2026-06-01).** If `SUM(invoice.balance_due) = 0` (fully paid, or no invoice → $0): status `completed`; earnings written on **gross = collected payments** (`getJobGross`), dated to today, **unless the gate holds them** (`review_status='pending_review'`, see below) in which case the job still reads `completed` but `tech_earnings` is deferred until approval. If a balance remains: status `holding` + `actual_end` (work done) + `job_completion_details` saved (status `pending`, persists parts/CC) but **NO earnings yet**: those fire when the balance later clears (Commit B), and only if not gated. Gross for the split = `getJobGross` (summed completed payments), not the billed invoice total.
  - **Gate (2026-06-06, IMPLEMENTED):** when `companies.settings.require_earnings_review` is ON and the completer (`req.userRole`) is NOT owner/admin, `review_status='pending_review'` is stamped and `saveJobEarnings` is skipped at `/complete` (jobs.js) AND at `reconcileJobEarnings` (profit.js) on any later clear. Owner/admin completers, and the OFF default, stamp `'approved'` and fire earnings exactly as before. Release: `complete-job.approve-earnings`.
- **failure_modes:** `validation-reject` (400 "Profit allocation conflict" when source%+tech%>100, runs before any mutation, before the holding/completed branch).
- **parity:** MATCH: both surfaces send the same body; the holding/earnings-on-paid logic is backend-side (no client change).
- **status:** PARTIAL (QA#105)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#43 fixed in code 2026-12-04 (not yet deployed): web hides Send Receipt, Cancel and Completed on completed, cancelled and deleted jobs; web build OK, not click-tested yet. Commit A (2026-06-01): earnings = real collected money. Gross unified to `getJobGross` = `SUM(payments.amount WHERE status='completed')` joined to the job's invoices (one source of truth, mirrors the collections report). Completion now branches: fully paid → `completed` + earnings (dated today); balance remaining → `holding` + `actual_end` + completion record saved, no earnings. **Commit B pending:** the payment/refund/ScanPay trigger that fires a holding job's earnings when its balance later clears (today a holding job does NOT auto-complete on later payment yet). **2026-12-04 QA pass:** **QA#105 (OPEN, low):** web always shows "Job completed!" (JobDetail.jsx:403) even when B held the job (holding / pending review); Android shows nothing. **QA#43** (Job Detail): web shows the Completed button on completed/cancelled/deleted jobs, so this route can be re-run. (The "Commit B pending" text above is history; Commit B is built, see drift flags.)

### `complete-job.partner-split`
- **label:** Parts / CC-fee / payment-collected inputs (partner jobs)
- **section:** partner-split
- **actors:** tech-user, owner
- **purpose:** Capture the deductions that drive the sender/receiver split: who supplied parts, parts amount, who collected payment, CC fee + who absorbs it.
- **visibility:** both surfaces, only when `job.agreement_id != null` (partner job). Web now renders the same form inside the Complete modal (Phase 1).
- **precondition:** Partner job (`agreement_id` set).
- **confirm:** n/a
- **route_chain:** part of `POST /jobs/:id/complete`
- **request_body:** `parts_paid_by` (sender/receiver/none), `parts_amount`, `payment_collected_by` (sender/receiver), `cc_fee_amount`, `cc_fee_paid_by` (sender/receiver/split)
- **side_effects:** `profit-calc`, `net = gross − parts − cc`; `sender_earns = net·senderPct%`, `receiver_earns = net·receiverPct%`; CC absorption subtracted per `cc_fee_paid_by`.
- **end_state:** `job_completion_details` carries correct net + split.
- **failure_modes:** none, web sends the same inputs as Android; if no invoice is loaded the web live-calc hides (display only) but the form still submits and the backend computes authoritatively.
- **parity:** MATCH.
- **status:** BROKEN (QA#66)
- **status_note:** Phase 1 (2026-05-31): web renders parts FilterChips (Company/Technician/No Parts), parts amount, payment-collected chips, a CC-fee toggle + amount + absorbed-by chips (Sender/Receiver/Split 50/50), and a live split calculator. Values sent are `sender/receiver/none/split` exactly as Android. Web-completed partner jobs now match Android's `job_completion_details`. **2026-12-04 QA pass:** **QA#66 (OPEN, money):** Android still sends `parts_amount` from the text field when "No Parts" is picked (JobScreens.kt:3026,3088,3200), skewing the partner split. Web sends 0. Std: W.

### `complete-job.payment-method`
- **label:** Payment Collected dropdown (web), REMOVED
- **section:** web modal
- **actors:** office, owner
- **purpose:** (Former) record how payment was collected. The control was dead (backend never read `payment_method`).
- **visibility:** removed from the web modal (Phase 1). For partner jobs, who-collected is now captured by `payment_collected_by` (see `complete-job.partner-split`).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** n/a, no longer sent.
- **request_body:** n/a (web body no longer includes `payment_method`).
- **side_effects:** none.
- **end_state:** n/a.
- **failure_modes:** none, the dead field was removed.
- **parity:** n/a.
- **status:** REMOVED
- **status_note:** Phase 1 (2026-05-31): the dead `payment_method` select was deleted from the web Complete modal; the web body no longer sends it. Real who-collected intent now rides `payment_collected_by` on partner jobs.

### `complete-job.notes`
- **label:** Completion Notes
- **section:** both
- **actors:** tech-user, owner
- **purpose:** Free-text note saved with the completion.
- **visibility:** always (both surfaces)
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** part of `POST /jobs/:id/complete`
- **request_body:** `notes`
- **side_effects:** `update-record` (`job_completion_details.notes`)
- **end_state:** Note saved with the completion record.
- **failure_modes:** none
- **parity:** MATCH, the only shared input.
- **status:** OK
- **status_note:** n/a
### `complete-job.confirm`
- **label:** Confirm Completion (partner split review)
- **section:** confirm
- **actors:** owner (sender/owning company only)
- **purpose:** The sending company reviews and confirms the partner split a receiver submitted.
- **visibility:** Android completion sheet, when `completion.status == pending && isSender && isPartnerJob`. Web: no UI.
- **precondition:** A pending partner completion exists; caller is the sender/owning company.
- **confirm:** n/a
- **route_chain:** `GET /jobs/:id/completion` (load) → `POST /jobs/:id/completion/confirm`
- **request_body:** n/a
- **side_effects:** `update-record` (`confirmed_by`, `confirmed_at`, status → `confirmed`)
- **end_state:** Partner completion confirmed.
- **failure_modes:** `permission-403` (non-sender). Web: `dead-code`, web never calls either endpoint, so a sender on web can't confirm.
- **parity:** ANDROID-ONLY.
- **status:** BROKEN (QA#40 + QA#73)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#40 fixed in code 2026-12-04 (not yet deployed): sender/receiver test is now sent_to vs my company on both apps (detail and list); web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending). Web orphans `GET /jobs/:id/completion` and `POST /jobs/:id/completion/confirm`, no confirm surface on web. **2026-12-04 QA pass:** Still no web UI (api.js:260,263 unused; **QA#73**). **QA#40:** Android `isSender = sent_by_company_id == null` (JobScreens.kt:2404,2945), but send-to-partner sets `sent_by_company_id` to the sender (jobs.js:1655-1664), so the real sender never gets the button. No one can confirm a partner split on either app.

### `complete-job.approve-earnings`
- **label:** Approve Earnings (release held / pending-review earnings)
- **section:** review
- **actors:** owner, admin (the "approve earnings" capability; see seam note)
- **purpose:** Release earnings that the pending-review gate is holding for a job a non-owner completed under `require_earnings_review`.
- **visibility:** Job Detail "Earnings pending review" banner, shown when `job.review_status == 'pending_review'`. The **Approve** button renders only for users where the capability passes (owner/admin today); non-approvers see the badge as informational. Both surfaces (web banner + Android banner).
- **precondition:** `review_status == 'pending_review'`.
- **confirm:** none (single tap; reloads after).
- **route_chain:** `POST /jobs/:id/approve-earnings`
- **request_body:** none.
- **side_effects:** `auth-guard` (`canApproveEarnings(req.user, job)` → 403 if not), `update-record` (`jobs.review_status='approved'`), `earnings-write` via the idempotent `reconcileJobEarnings` (fires `tech_earnings` on `getJobGross`, dated **approval/write day**; recomputes the partner split). No-op-safe if the balance has not cleared yet (settles later, now ungated).
- **end_state:** Earnings released and dated to the approval day; job continues to read `completed`/`holding` by its balance.
- **failure_modes:** `permission-403` (caller lacks the approve-earnings capability).
- **parity:** MATCH (web + Android both render the banner + approver-only button).
- **status:** OK
- **status_note:** 2026-06-06. Authority is the single function `canApproveEarnings(user, job)` (auth.js) = owner/admin in v1, commented as the **SEAM** where the future granular per-actor `approve_earnings` permission plugs in. Framed as a capability, not a role, in naming + UI. Earnings date to approval day (editable close date is a separate future feature).

### `complete-job.cancel`
- **label:** Cancel / Back
- **section:** nav
- **actors:** tech-user, owner
- **purpose:** Leave without completing.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Returns to Job Detail.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
---

## THE MONEY MATH (reference)

- **Gross (Commit A, 2026-06-01):** `gross = getJobGross(jobId)` = `SUM(payments.amount WHERE status='completed')` joined to the job's invoices: **real collected money**, one source of truth (utils/profit.js, mirrors the collections report). Replaced the old billed sources (latest-invoice / line-items / amount_paid). Earnings fire **only when fully paid** (`SUM(invoice.balance_due)=0`); a completion with a balance → `holding` + `actual_end`, no earnings yet.
- **Guard:** `source% + effectiveTechPct > 100` → HTTP 400 "Profit allocation conflict". Runs before any mutation (before the holding/completed branch).
- **Partner split:** `net = gross − parts_amount − cc_fee_amount`; `sender_earns = net·senderPct%`, `receiver_earns = net·receiverPct%`; then CC absorption subtracted per `cc_fee_paid_by` (sender / receiver / split 50-50). Gross now = collected payments.
- **Tech three-slice:** `netProfit = gross − material_cost` (`gross` = collected payments; material_cost from `job_line_items`); `source = netProfit·sourcePct%`, `tech = netProfit·techPct%` (owner/admin → techPct=0), `company = remainder`.
- **4 actors:** owner self → techPct 0; roster tech → `roster_techs.commission_pct`, writes `roster_tech_id`; app-user tech → full material-policy branching; partner-received → sender/receiver split + the receiver's assigned actor also gets a `tech_earnings` row.
- **Writes (fully-paid):** `job_completion_details` (status `pending`) → `jobs` (status `completed`, actual_end, **review_status**) → `tech_earnings` (DELETE then INSERT, dated `created_at=NOW()` = clear-day) → `material_reimbursements` (if any). **Writes (holding):** `job_completion_details` (status `pending`, persists parts/CC) → `jobs` (status `holding`, actual_end, **review_status**). No `tech_earnings`. **Gate:** when `review_status='pending_review'` the `tech_earnings`/reimbursement writes are SKIPPED at both `/complete` and `reconcile`; they run later on `approve-earnings` (dated approval day).

---

## SCREEN-LEVEL DRIFT FLAGS

- **Partner-split money gap (web): RESOLVED (Phase 1, 2026-05-31).** Web now renders the parts/CC form for partner jobs and sends the same body as Android, so web-completed partner jobs produce the same `job_completion_details` numbers. No more overstated earnings.
- **Web payment_method: RESOLVED (Phase 1)**, the dead select was removed; web no longer sends `payment_method`.
- **No web confirm surface**, `GET/POST /completion[/confirm]` orphaned on web. (Unchanged, Phase 1 did not add a confirm UI.)
- **Two completion paths, web side closed (Phase 1):** web's Status modal "Completed" now opens the Complete modal instead of `POST /status?completed`, so web completion always runs the `/complete` path (guard + partner split + `job_completion_details`), mirroring Android. The legacy backend `/status?completed` branch still EXISTS but web no longer uses it for completion. **Honest caveat:** the `/status?completed` branch also runs three side-effects that `/complete` does NOT, source-contact notify, truck inventory deduction, membership `next_job_date` advance (jobs.js 879-934). Android completes via `/complete` only, so it already skips these; web now matches Android. Porting those three into `/complete` is a recommended **backend follow-up** (out of this web-only scope).
- **`tip_amount` column** exists on `job_completion_details` but neither surface captures a tip → always 0 (dead column).
- **`/complete` is not transactional:** a post-hook failure can leave the job `completed` with no `tech_earnings` row (silent partial state).
- **Gross sources UNIFIED (Commit A, 2026-06-01):** all earnings/profit gross now flows through one helper `getJobGross` = summed completed payments. Replaced the prior 3 drifted sources: partner-split latest-invoice (jobs.js), three-slice line-items→invoice→amount_paid (profit.js `saveJobEarnings`), and legacy `calculateTechEarnings` line-items SUM (jobs.js). (Note: `sources.js` "revenue by source" report intentionally stays **billed** revenue, a distinct concept from collected earnings; not changed.)
- **Earnings = real collected money (Commit A):** earnings fire only when an invoice's balance is fully paid; partial → `holding` + `actual_end`, no earnings. The completion record (parts/CC) is persisted at holding (status `pending`) so the split can be finalized later. **Commit B BUILT (2026-06-01):** `reconcileJobEarnings(jobId, companyId)` (`backend/utils/profit.js`) is the payment-event trigger, wired into `POST /invoices/:id/payment`, `POST /payments/:id/refund`, and the ScanPay webhook. When a later payment clears a work-done holding job's balance, it auto-completes the job and fires earnings on `getJobGross` dated to the clear-day (`tech_earnings.created_at=NOW()`) + recomputes the partner split (kept `pending` for sender confirm). Refunds claw back: `getJobGross` nets `refund_amount`, earnings recompute down, and a reopened balance flips `completed` → `holding`. Deposit-holding (`actual_end` null) is never auto-completed. The full money model (collect → settle → clawback) is complete.
- **`$0`-collected completion:** a fully-paid job with `getJobGross=0` (no payments / no invoice) → `completed` with $0 earnings (intended: only real money pays out).
- **Holding now has two meanings:** estimate-deposit holding (`actual_end` null, deposit taken, work pending) vs work-done holding (`actual_end` set, balance owed). Distinguish by `actual_end`.
- **Pending-review earnings gate BUILT (2026-06-06):** opt-in `companies.settings.require_earnings_review` (JSON, default absent/OFF). When ON, a non-owner/admin completer's earnings are held (`jobs.review_status='pending_review'`, a column, NOT a `jobs.status` enum value, so the job still reads completed/holding). BOTH earnings fire-points gate on it: `/complete` (jobs.js) skips `saveJobEarnings`, and `reconcileJobEarnings` (profit.js) skips it on any later clear (payment/ScanPay/refund-repay — reconcile is the one chokepoint, this closed the leak). Release via `POST /jobs/:id/approve-earnings`, guarded by `canApproveEarnings(user, job)`. Default `'approved'` → existing/legacy/owner jobs and the OFF default behave exactly as before (additive change).
- **Clear-day equivalence, gated case (corrects the prior note):** ungated earnings are dated `created_at=NOW()` = the clear-day (true while reconcile fires at clear-time). For GATED earnings the write is deferred to approval, so they date to the **approval/write day**, NOT the clear-day. Restoring clear-day dating for gated earnings needs an editable close date + a `saveJobEarnings` date param (a separate FUTURE feature, not built here).
- **Authority seam (forward-compat):** `canApproveEarnings(user, job)` in `backend/middleware/auth.js` is the SINGLE authority for releasing earnings. v1 body = `['owner','admin'].includes(user.role)`. It is commented as the seam where the future granular per-actor `approve_earnings` permission plugs in (swap the body, signature already takes `job`). Do NOT inline role checks elsewhere for earnings approval. Framed as a capability, not a role, in naming + UI.

- **QA part 1, 2026-12-05 (pushed to staging):** QA#66: Android sends parts 0 on No Parts (web parity). Fixed in code, not tested live (writes money records).

## 2026-12-11 batch (G3)
- **QA#105 FIXED:** both apps show the server message after completing (held = awaiting full payment).

## 2026-12-16 David's 102 item 23: partner jobs take parts from the parts list (web + Android)
- On a partner job the Complete form reads `GET /jobs/:id/partner-parts` (both companies see each side's parts). When the list has parts they replace the typed "Who provided parts?" amount: each part counts for the company that added it and goes back to that side in full before the split. The typed amount stays only when the list is empty (now also paid back to the side picked).
- Live calculation = server `partnerSplit`: base = total - parts (card fee comes off the side picked), sender = base x sender % + sender parts, partner = base x partner % + partner parts. Sender + partner = total - card fee.
- Stored on job_completion_details.parts_sender / parts_receiver. Old confirmed closings are not recomputed by themselves. JOB-00035 was recomputed on staging 2026-12-16 at David's request (propose + approve): $435 / $535. The payment/refund recompute (utils/profit.js reconcile) now uses the same per-side rule.

## 2026-12-16 David's split rule (staging: backend 455bb3b, web ab313c5, Android c6aacd4)
- Partner live calc (both apps): base = total - card fee - parts; sender = base x sender % + sender parts + sender fee; partner = base x partner % + partner parts + partner fee. The card fee goes back to the side picked in "Who collected payment?" (payment_collected_by). The "Absorbed by" chips are removed; cc_fee_paid_by is now sent equal to payment_collected_by. Sender + partner = total.
- Stored on job_completion_details.fee_sender / fee_receiver (migration 0071). Old rows above that mention CC absorption by cc_fee_paid_by are superseded.
- QA: JOB-00038 TEST $500, $60 sending part, $15 fee collected by the receiver: Net $425, $315 / $185 on web and Android (TEST data removed).
- JOB-00035 left as is ($30 fee, $435 / $535), at David's request. A money event on it would recompute it under this rule.

## 2026-12-23 David: closed-job pay fix (staging only)
- **Close date** field (`close-date`) on Complete Job, web and Android (DatePickerDialog, weeks start Monday, no future days, company time zone on the server). First close opens on today; completing again opens on the original date and keeps it unless changed. Sent as `close_date`.
- Server (`POST /jobs/:id/complete`, `/manual-close`): bad date 400, future 400, a different date on an already closed job needs "Can reopen jobs" (403 `toggle: reopen_jobs`). A roster tech's job link sends no date: it closes today, re-closing keeps the original. `POST /jobs/:id/status completed` sets today when the job has no close date.
- Every money report counts the job on the close date (earning rows stamped noon of that day in the company zone). The invoice due date is the close date; a signed billing agreement's own due date wins.


## 2026-12-24: Review request
- Completing a job can queue the customer's review request (Ailot rule, switch on Review Platforms). Once per job. See automation.md, 2026-12-24.
