# Screen Map, Payroll

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `payroll` |
| `display_name` | Payroll |
| `surfaces` | android, web |
| `route_android` | `payroll` → `PayrollScreen` (PayrollScreens.kt) + `ActorReportScreen` (per-actor drill, route `payroll/report/{actorType}/{id}`), `TechPaySettingsScreen`, `ReimbursementsScreen`, `ProfitSimulatorScreen` |
| `route_web` | `/payroll` → `Payroll` (Payroll.jsx, hub with Overview / Job Report / By Tech tabs from src/pages/payroll/), `/payroll/reimbursements` → `payroll/Reimbursements.jsx`, `/payroll/simulator` → `payroll/ProfitSimulator.jsx` (routes to be added in App.jsx) |
| `primary_actors` | owner, manager |
| `purpose` | Pay the field team. **2026-12-05 (web parity build, in code, not deployed):** web now mirrors the Android hub (see the drift flag at the bottom). Before that: web was a thin read-only earnings list (by actor, drill into a report); Android is the full hub, company P&L overview, per-tech balance-owed with bonuses/deductions, pay settings, profit simulator, reimbursements, and a per-job report. Reads `tech_earnings` (the profit engine's output). |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#56 (not tested: needs deploy); partly fixed: QA#44 (still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage), QA#45 (still open: gear only shows for techs with earnings in the range); still open: QA#55 (awaiting David's decision). Prior: 2026-12-04 · re-verified vs staging code (QA pass): QA#44, QA#56 broken; QA#55, QA#88 partial; QA#88 delete dead; QA#25 payroll defaults match. Prior: 2026-07-08 · P2.27 step 4b: Android per-actor drill migrated off `/payroll/tech-report` onto the Bundle-4 `/reports/{tech,roster,source}/:id` endpoints (same reference columns + numbers as web). New `ActorReportScreen` (Pay Statement / Source Settlement, reference-column rows + payment-method breakdown); Overview + By-Tech route by `actorType`; By-Tech now includes roster + sources (F-b). Old `TechReportScreen`/`getTechReport` removed. VERIFIED ON-DEVICE (emulator up_test): Rob Roster month = 2 jobs/$1,050/$420 net/$780 all-time reconciles to Overview + web; Google Local Services source = $75/1 job; dates formatted (F-c). Artifacts scratchpad/p27b_*.png. Prior: 2026-07-06 · P2.1h/F9: web `/payroll` now route-gated by `RequirePermission section=accounting_earnings level=view` (mirrors the backend `/payroll/summary` guard) — a role with `accounting_earnings:none` (e.g. dispatcher) gets a clean "Access denied" instead of the shell; a technician (`edit_self`) still passes, matching the backend which serves them the view. Sidebar + mobile BottomNav hide Payroll via `can(accounting_earnings,view)`. Prior: 2026-07-06 · P2.1f/F7: fixed the Android `/payroll/summary` ROSTER branch job-count fan-out (was a jobs×tech_earnings cross-join inflating roster earnings ~8×) — rewritten to LATERAL like the user branch; contract test asserts roster earnings == Σ per-job tech_profit == /reports/earnings. Prior: 2026-06-06 · Option-1 payroll: dead period-lock/finalize machinery RETIRED (4 routes + 4 Android bindings removed); range-based mark-paid added (`POST /payroll/earnings/mark-paid`, reuses `tech_earnings.paid/paid_at`, no periods); `saveJobEarnings` now preserves `paid/paid_at` across recompute. `payroll_periods` table + `payroll_period_id` columns retained-but-inert (no migration). Prior: 2026-05-31 Stage-1 audit, commit 79940c8. |

### load_sequence
**Web (2026-12-05):** `GET /payroll/summary` with `period=today|week|month` or `from=&to=` (Custom Range), same as Android; Job Report tab → `GET /payroll/job-report` (same params); drill uses the summary row `id` + `is_roster`/`is_source` (no more name matching). Export CSV still uses `/reports/earnings/export` with the server-echoed `summary.period` from/to. Earlier web: `GET /reports/earnings?from=&to=` with name-matched drill ids. **Android:** `vm.loadSummary(period)` → `GET /payroll/summary` (period = today/week/month/custom); Job-Report tab → `GET /payroll/job-report`; per-actor drill (`ActorReportScreen`) → `GET /reports/{tech,roster,source}/:id?from=&to=` (P2.27 step 4b).

**How earnings are read**, both aggregate `tech_earnings` in a three-branch UNION (user / roster / source):
- `/reports/earnings` (web): `total = SUM(te.amount)` (techs/roster) or `SUM(te.source_cost)` (sources), grouped by actor; returns `{earnings, from, to}`.
- `/payroll/summary` (Android): LATERAL aggregates `gross_earnings = SUM(tech_profit)`, `total_sales = SUM(gross_job_total)`, `total_material = SUM(material_cost)`, and `balance_owed = SUM(tech_profit WHERE NOT paid) + pending_bonuses − pending_deductions`. **P2.1f/F7:** all three branches now use LATERAL — the ROSTER branch previously did `jobs × tech_earnings` under `GROUP BY`, multiplying roster earnings by the completed-job count (Tina $7,680 vs correct $960); web's `/reports/earnings` was always correct, so this bug surfaced only on the Android Payroll screen.

### entry_points
- Both: More/Settings → Payroll.

---

## ACTIONS

---

### `payroll.date-range`
- **label:** Date range (web From/To) · Period chips (Android Today/Week/Month/Custom)
- **section:** header
- **actors:** owner, manager
- **purpose:** Scope the payroll window.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web `GET /reports/earnings?from=&to=`; Android `GET /payroll/summary` (period → server-resolved dates)
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Earnings recomputed for the window.
- **failure_modes:** none.
- **parity:** DIVERGENT, web exposes explicit From/To date inputs; Android uses preset period chips (today/week/month/custom) and a different endpoint.
- **status:** OK
- **status_note:** QA#25 (payroll part, 2026-12-04): defaults now match, both month-to-date (Payroll.jsx:33-34; PayrollScreens.kt:180,388; server month = 1st to month end in company time, timezone.js:63). Small edge: web uses the browser date. Payments half of QA#25 belongs to the Payments screen.
### `payroll.earnings-list`
- **label:** Earnings by actor (tech / roster / source)
- **section:** list
- **actors:** owner, manager
- **purpose:** Show each actor's earnings for the window.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web `GET /reports/earnings`; Android `GET /payroll/summary`
- **request_body:** n/a
- **side_effects:** read-only over `tech_earnings`.
- **end_state:** Per-actor totals (web: a list + summary table; Android: tech pay cards).
- **failure_modes:** none.
- **parity:** DIVERGENT, same underlying table, different endpoints and richness. Web shows name/jobs/total; Android shows sales/material/earnings/bonuses/deductions/balance-owed per tech.
- **status:** PARTIAL
- **qa:** QA#55 (OPEN, 2026-12-04): web totals = SUM(te.amount) (reports.js:300,318); Android = SUM(tech_profit) via /payroll/summary (payroll.js:525-575). Hourly techs can show different pay; web has no balance, bonuses or deductions (Payroll.jsx:39, PayrollScreens.kt:188). Decision relayed from David's chat 2026-12-04 (not quoted here): Android's math is the standard, web to match. Gap size not measured.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#55 still OPEN, awaiting David's decision. Both UNION user + roster + source rows; roster `last_name='(Roster)'`, source `last_name='(Source)'`.

### `payroll.company-overview`
- **label:** Company P&L overview (Sales / Material / Source / Tech Payout / Company Profit / Jobs)
- **section:** overview
- **actors:** owner, manager
- **purpose:** Company-level profit summary for the window.
- **visibility:** Android Overview tab only.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /payroll/summary` (totals block)
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Company financial summary.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY, web has no company-profit overview (just per-actor earnings).
- **status:** PARTIAL
- **qa:** QA#88 (OPEN): P&L is listed as an Android-only payroll gap.
- **status_note:** n/a
### `payroll.actor-drilldown`
- **label:** Open actor report ("Full Report" / clickable card)
- **section:** list
- **actors:** owner, manager
- **purpose:** Drill into one actor's detailed report.
- **visibility:** when an id resolves (web) / always (Android).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web → `/reports/team/:userId` | `/reports/roster/:id` | `/reports/source/:id` (ids resolved by name from the directory endpoints); Android "Full Report" / By-Tech card → `ActorReportScreen` which calls the SAME `GET /reports/{tech,roster,source}/:id` endpoints as web (P2.27 step 4b — migrated off the old `/payroll/tech-report`), routing by `TechPaySummary.actorType`. Android sends explicit `from`/`to` (month/week-to-date) so the drill reconciles to the cent with the Overview cards + web.
- **request_body:** n/a
- **side_effects:** `navigate`.
- **end_state:** Actor report screen. tech/roster = **"Tech Balance Sheet"** (P2.27, all 3 surfaces — web `TechBalanceSheet.jsx`, Android `TechBalanceRow`, report PDF `drawBalanceSheetTable`): per-job columns Ticket # | Client Info (name+addr) | Date Closed | Job Type | Total | Payment ("Method (Collector)", one line per payment; split=multi-line; method map cc/scanpay/venmo/cashapp/payment_link→CC, zelle/check→Check, cash→Cash, other→Other) | Parts & Fees (T.Part/C.Part/Fees) | Tech Profit (Cut + pay_model-adaptive Rate/Hours) | Balance (per-job settlement = tech_collected − cut − tech-paid parts; +ve tech owes company, −ve company owes tech). Bottom TOTAL + REPORT BALANCE (no top headline / no all-time line). source = Source Settlement (unchanged).
- **failure_modes:** web drill-down silently disabled when the name→id lookup misses (no `targetPath`).
- **parity:** CONVERGED (P2.27 step 4b) — both platforms now drill into the SAME `/reports/{actor}` endpoints with the same numbers; Android's By-Tech tab now lists roster techs + sources (sourced from `payroll/summary`, F-b fixed), previously user-techs only.
- **status:** OK
- **status_note:** Re-checked 2026-12-04: still converged; Android has no /payroll/tech-report call left (comments only, PayrollScreens.kt:238,830). Web resolves the actor id by matching first/last name against `/users/technicians`, `/roster-techs`, `/sources/contacts` (the earnings rows don't carry ids).

### `payroll.export-csv`
- **label:** Export CSV
- **section:** header
- **actors:** owner, manager
- **purpose:** Download the earnings as CSV.
- **visibility:** web only.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /reports/earnings/export` (blob)
- **request_body:** n/a
- **side_effects:** file download.
- **end_state:** CSV saved.
- **failure_modes:** none.
- **parity:** WEB-ONLY, the Android hub has no CSV export.
- **status:** PARTIAL
- **qa:** QA#88 (OPEN): web-only payroll gap.
- **status_note:** n/a
### `payroll.bonus-deduct`
- **label:** Add Bonus / Add Deduction (per tech)
- **section:** tech card
- **actors:** owner
- **purpose:** Add a one-off bonus or deduction to a tech's pay.
- **visibility:** Android tech cards.
- **precondition:** n/a
- **confirm:** amount + reason dialog.
- **route_chain:** `POST /payroll/bonuses` · `POST /payroll/deductions` (both ownerOrAdmin)
- **request_body:** bonus `{ user_id, amount, reason }`; deduction `{ user_id, amount, reason, deduction_type }`
- **side_effects:** inserts a `tech_bonuses` / `tech_deductions` row (counts toward `pending_bonuses`/`pending_deductions`). Correction 2026-12-04: the period flow that settled them is retired and range Mark Paid only touches `tech_earnings`, so these never settle (QA#56).
- **end_state:** Balance-owed reflects the adjustment.
- **failure_modes:** none observed.
- **parity:** ANDROID-ONLY, web has no bonus/deduction UI.
- **status:** PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#56 fixed in code 2026-12-04 (not yet deployed): B mark-paid settles pending bonuses/deductions up to the end date, in one transaction; not tested: needs deploy. QA#88 (OPEN): Android only. QA#56 (OPEN): never settled by Mark Paid.

### `payroll.qa88-bonus-delete`
- **label:** Delete bonus / deduction
- **section:** tech card
- **actors:** owner
- **purpose:** Remove a bonus or deduction entered by mistake.
- **visibility:** none (no button on web or Android).
- **route_chain:** `DELETE /payroll/bonuses/:id` · `DELETE /payroll/deductions/:id` (payroll.js:211,267)
- **side_effects:** would delete the row.
- **end_state:** not reachable.
- **parity:** Android binds the routes (ApiService.kt:695,704; CrmRepository.kt:595,598) but no screen calls them; web has no bonus UI.
- **status:** DEAD
- **status_note:** QA#88 (OPEN, 2026-12-04): bonuses and deductions can't be deleted anywhere.
### `payroll.pay-settings`
- **label:** Pay Settings (gear, per tech)
- **section:** tech card
- **actors:** owner
- **purpose:** Edit a tech's pay model / rate / commission.
- **visibility:** Android tech cards.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** intended `GET/PUT /payroll/tech-settings/:userId` (payroll.js:792,806). **Actual (2026-12-04):** `TechPaySettingsScreen` loads with `GET /users/:id` and saves with `PUT /users/:id` (TechPaySettingsScreen.kt:47-56, CrmRepository.kt:620-624).
- **request_body:** first/last name, email, phones, address, emergency contact, worker_type, material_policy, commission_pct, hourly_rate, sub_pct, preferred_pay_method, reimbursement_note, internal_notes. PUT /users only reads name, email, phone, role, color, hourly_rate, commission_pct, password, permissions (users.js:123).
- **side_effects:** updates the user's pay fields.
- **end_state:** Pay settings saved.
- **failure_modes:** none observed.
- **parity:** ANDROID-ONLY. QA#45: web has no way to set tech pay (see team-members).
- **status:** BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#44 partly fixed in code 2026-12-04 (not yet deployed): Android pay fields load and save via /payroll/tech-settings; still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage; not tested: needs a save on staging. QA#45 partly fixed in code 2026-12-04 (not yet deployed): web Payroll gear opens TechPaySettingsModal (/payroll/tech-settings); still open: gear only shows for techs with earnings in the range; tested on web. QA#44 (OPEN, verified): worker_type, material_policy, sub_pct, reimbursement_note and the rest are dropped but the screen says "Profile saved". GET /users/:id doesn't return worker_type/material_policy/sub_pct either (users.js:58-60), so the form opens on defaults. Fix: use the already-wired /payroll/tech-settings routes (ApiService.kt:724,727). QA#88: Android only.
### `payroll.simulator`
- **label:** Simulator
- **section:** quick-access
- **actors:** owner, manager
- **purpose:** Model a job's profit split before committing.
- **visibility:** Android quick-access.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `POST /payroll/simulate` → `ProfitSimulatorScreen`
- **request_body:** (job params), UNVERIFIED exact body
- **side_effects:** none (compute only).
- **end_state:** Simulated split shown.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY.
- **status:** PARTIAL
- **qa:** QA#88 (OPEN): Android-only gap.
- **status_note:** n/a
### `payroll.reimbursements`
- **label:** Reimburse
- **section:** quick-access
- **actors:** owner, manager
- **purpose:** Review/approve/pay material reimbursements owed to techs.
- **visibility:** Android quick-access.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /payroll/reimbursements` → `ReimbursementsScreen`; approve `POST /payroll/reimbursements/:id/approve`; pay `POST /payroll/reimbursements/:id/pay`
- **request_body:** none
- **side_effects:** flips `material_reimbursements` status.
- **end_state:** Reimbursement approved/paid.
- **failure_modes:** none observed.
- **parity:** ANDROID-ONLY, web has no reimbursements screen.
- **status:** PARTIAL
- **qa:** QA#88 (OPEN): Android-only gap.
- **status_note:** Reimbursement rows are created by the profit engine on completion (tech_reimbursed material policy).

### `payroll.job-report`
- **label:** Job Report tab
- **section:** tabs
- **actors:** owner, manager
- **purpose:** Per-job profit breakdown for the window.
- **visibility:** Android Job-Report tab.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /payroll/job-report`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Per-job rows.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY.
- **status:** PARTIAL
- **qa:** QA#88 (OPEN): Android-only gap.
- **status_note:** n/a
### `payroll.mark-paid`
- **label:** Mark range paid (pay run)
- **section:** pay-run
- **actors:** owner, admin
- **purpose:** Record that the team was paid for the current date range — sets `tech_earnings.paid` so balance-owed / paid-vs-unpaid reflect reality.
- **visibility:** web "✓ Mark Paid" button (header, beside Export CSV); Android "Paid" toolbar action (💲 icon). Both use the range/period already on screen.
- **precondition:** a date range (web From/To) or named period (Android chips: today/week/month/custom) — backend rejects a call with neither.
- **confirm:** yes (money action) — web Modal, Android `AlertDialog`.
- **route_chain:** `POST /payroll/earnings/mark-paid` (`ownerOrAdmin`)
- **request_body:** `{ from, to, user_id? }` (web sends explicit `from`/`to`; Android sends `{ period }` or `{ from, to }`). Backend resolves dates via the same `resolveDates` helper `/summary` uses.
- **side_effects:** `UPDATE tech_earnings SET paid=true, paid_at=NOW() WHERE company_id AND created_at::date BETWEEN from AND to [AND user_id] AND paid=false`. Returns `{ count, from, to }`. **No `payroll_period_id` involvement.**
- **end_state:** Earnings in range marked paid; both UIs reload so balance-owed / paid counts update.
- **failure_modes:** 400 if no range/period; 403 if not owner/admin.
- **parity:** MATCH, both surfaces, range/period-scoped, confirm-then-reload.
- **status:** OK (QA#56 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **qa:** QA#56 (OPEN, 2026-12-04): only `tech_earnings` is updated (payroll.js:132-160). Android balance_owed adds `pending_bonuses` (tech_bonuses NOT paid) minus `pending_deductions` (tech_deductions NOT applied), with no date limit (payroll.js:552-561), and nothing sets those flags any more, so Android still shows a balance after payment. Fix in backend.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#56 fixed in code 2026-12-04 (not yet deployed): B mark-paid settles pending bonuses/deductions up to the end date, in one transaction; not tested: needs deploy. 2026-06-06. Replaces the retired `payroll_periods` lock/finalize flow. `paid` survives recompute (saveJobEarnings carries `paid/paid_at` across its DELETE+INSERT), so a later payment/refund/review-approval recompute does not silently un-pay a settled tech.

---

## SCREEN-LEVEL DRIFT FLAGS

- **Massive surface asymmetry**, web Payroll is a read-only earnings list (`/reports/earnings`) with CSV export and drill-down to the Reports module; the entire hub (company P&L, balance-owed, bonuses, deductions, pay settings, simulator, reimbursements, job report) is **Android-only** via `/payroll/*`.
- **Two earnings endpoints**, web reads `/reports/earnings` (`SUM(amount)`); Android reads `/payroll/summary` (`SUM(tech_profit)` + bonuses/deductions → `balance_owed`). Same `tech_earnings` table, different math/columns.
- **Period-lock machinery RETIRED (Option-1, 2026-06-06).** The dead `payroll_periods` create/lock/mark-paid routes (payroll.js) and the 4 Android `ApiService` period bindings were removed, so they can never be wired to conflict with the live earnings model. The `payroll_periods` table and the `payroll_period_id` columns on `tech_earnings`/`tech_bonuses`/`tech_deductions` are **retained-but-inert** (no destructive migration). Replaced by the range-based `payroll.mark-paid` action.
- **`paid` survives recompute (Option-1).** `saveJobEarnings` reads the prior row's `paid/paid_at` before its DELETE and carries them into the new row (utils/profit.js), so a recompute (late payment / refund clawback / review approval) keeps a settled earning marked paid — only the amount changes. First compute (no prior row) is `paid=false`.
- **`tech_earnings.paid` now has a live writer.** Before, `paid` was read everywhere (balance_owed, paid/unpaid splits) but only the dead period route wrote it. The range mark-paid endpoint is now the single writer, so balance-owed actually decreases when you pay the team.
- **Web drill-down is name-matched**, `/reports/earnings` rows carry no ids, so web resolves actor ids by matching names against the directory endpoints; a name miss silently disables the drill-down.
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#56 (not tested: needs deploy); partly fixed: QA#44 (still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage), QA#45 (still open: gear only shows for techs with earnings in the range); still open: QA#55 (awaiting David's decision).
- **QA pass 2026-12-04:** open QA#44 (pay settings wrong route), QA#56 (Mark Paid leaves bonuses/deductions), QA#55 (different math, Android is standard), QA#88 (platform gaps + no bonus delete), QA#45 (no tech pay on web). QA#25 payroll defaults now match. Old `period-finalize` dead item: FIXED (retired).
- **UNVERIFIED:** `simulate` body. (Android `tech-settings` PUT body answered 2026-12-04: the screen never calls it, QA#44.) (Android `By Tech` tab VERIFIED 2026-07-08 P2.27 4b: lists all `payroll/summary` actors incl. roster/source, drills via `actorType` to `ActorReportScreen`.)

- **QA part 1, 2026-12-05 (pushed to staging):** QA#44: tech profile fields (phone2, address, emergency contact, preferred pay, reimbursement note, internal notes) saved on users (migration 0045). VERIFIED by API round trip.

- **Web parity build 2026-12-05 (in code, NOT committed or deployed, needs the two App.jsx routes):** web Payroll now runs on `/payroll/summary` (QA#55: Android math on both). Added on web: period picker (Today / This Week / This Month / Custom Range with From/To), Refresh, Simulator + Reimburse buttons, Overview tab (company P&L card + tech pay cards with balance owed, Full Report, Bonus, Deduct, gear), Job Report tab (`/payroll/job-report`, expandable breakdown), By Tech tab (team + roster + source, opens `/reports/team|roster|source/:id`), Add Bonus / Add Deduction Modals (`POST /payroll/bonuses`, `POST /payroll/deductions` with `deduction_type: other`), Reimbursements page (Pending / Approved / Paid, Approve, Mark Paid behind a confirm Modal), Profit Simulator page (`POST /payroll/simulate`). Web-only kept: Export CSV. Web divergences: Bonus / Deduct / gear only on team-tech rows (roster/source ids are not users), and Bonus / Deduct / Approve / Mark Paid hidden unless `accounting_earnings:full` (server requires full; Android shows them and lets the server 403); reimbursement Mark Paid asks to confirm (Android does not). Custom Range on web sends from/to (Android sends `period=custom` with no dates, which the server treats as the last 30 days).

## 2026-12-11 batch (G6)
- **QA#88 FIXED:** bonuses and deductions can be deleted when not paid / not applied (server refuses otherwise): web Team report rows have Delete with a confirm; Android tech report rows have a delete icon with a confirm (DELETE /payroll/bonuses/:id, /payroll/deductions/:id). VERIFIED on web (test $1 bonus for Tess Tech created and deleted). Android: code check (Tess has no card in the period on the overview).
- **QA#88 web pages:** bonuses, deductions, reimbursements, simulator, job report and P&L exist on web since 2026-12-05 (d920bf7) and open with no errors. Export CSV stays web only (Android has PDF/send).

## 2026-12-13 batch 1 (David's 85, 86, 88, 90, 92, 93, 94)
- ONE split for payroll, reports and the simulator (backend utils/split.js), Uleadz math checked against Uleadz's own Technician + JobSource reports for a TEST job: net = collected - company parts - tech parts - card fees; source % and tech % both on net; tech gets tech-paid parts back; roster techs/partners always deduct; team members per profile.
- Team pay setup (TechPaySettingsModal / Android TechPaySettingsScreen): Commission only, Hourly, Hourly plus commission, Salary, Salary plus commission; salary + pay period; "take off Parts / Card fees" switches. Salary added per date range in GET /payroll/summary (salary_amount).
- 2026-12-14 TAX IN THE SPLIT (David item 97, staging): company switch "Take tax off before the split" on Settings > Tax Areas (companies.split_tax_off, default OFF = tax stays in, the numbers before this change). Each person can follow it or override it: Team pay setup "Tax in the split: Company setting / Take tax off / Keep tax in" (users.split_tax), roster tech Add/Edit (roster_techs.split_tax). Tax amount = each invoice's tax_total in the share paid (amount_paid/total), capped at the money collected. Company switch moves the net (source and company); the tech override moves only that tech's cut. Applies to every closing (office and link) through saveJobEarnings; the simulator accepts an optional tax. NOT applied to the partner split (two companies; David to decide) or the subcontractor % of gross. Jobs closed before a change keep their numbers until reopened/closed again. VERIFIED on staging JOB-00063 ($512 incl. $12 tax, $80 tech part, 40%): default cut $172.80 / balance $259.20; company off $168.00 / $264.00; company in + tech off $168.00 / $264.00; company off + tech in $172.80 / $259.20; restored to default.
- 86: no "pending review"; a closed job posts at once; every later change (payments, parts, edits, status) re-posts.
- 88: statements show the rate the job used, "(overridden)" on overrides; profile rate unchanged. 90: Tech Balance Sheet uses who collected (payments.collected_by) and tech-paid parts.
- 92: per-job Paid / Unpaid (POST /payroll/earnings/job/:jobId/paid, Approve and pay out), "Paid, more owed" when a paid job changed later; payroll cards show "All time unpaid" (GET /payroll/unpaid); range Mark paid can target a roster tech.
- 94: Profit Simulator inputs: total, company parts, tech parts, paid by (method fee), hours, team or roster tech, job source (list), override source/tech %; same split.
- Verified on staging (qa/money.js all PASS).

## 2026-12-15 refund rule (David: "the tech's cut comes off as a minus line on the next pay")

### `payroll.refund-adjustment-line`
- **what:** a job that was already marked paid and then refunded re-posts the tech's pay lower (saveJobEarnings keeps `paid_amount` = what was paid). The difference shows on the pay card as a red box: "Refund on paid job JOB-xxxxx (date) -$x.xx" (a raise shows "Change on paid job ... +$x.xx"). Date = latest refund on that job.
- **route_chain:** `GET /payroll/summary` now returns per team member and roster tech `paid_adjustments` (sum, any date, like pending bonuses/deductions) and `adjustments: [{job_id, job_number, job_title, amount, refunded_at}]`; `balance_owed` includes `paid_adjustments`. Sources get 0.
- **settled by:** `POST /payroll/earnings/mark-paid` sets `paid_amount = net_payout` on those rows for the same person scope; response adds `adjustments_settled`. The per-job paid route already did this.
- **no double count:** `/payroll/unpaid` already showed the same difference (net_payout - paid_amount); unchanged.
- **also fixed:** mark-paid per-tech / per-roster filters were written `user_id = 4` (no `$`), so a one-tech pay run errored; a roster-only run no longer settles every team member's bonuses/deductions.
- **web:** PayrollOverviewTab.jsx TechPayCard `data-testid="pay-adjustments"` (837df0b). **Android:** PayrollScreens.kt TechPayCard, `TechPaySummary.adjustments` / `PayAdjustment` (68adc2e). Backend ba1862b.
- **tested (staging, TEST job JOB-00068, Tess Tech 40%):** $200 cash, job paid ($80), refund $50 dated 12/16: summary paid_adjustments -20, line shown, /unpaid -20, job went to holding (existing clawback). Pay run for 12/15 Tess: adjustments_settled 1, balance 0. Second refund $20: line -$8 on both apps (screenshots).

### 2026-12-15 follow-up
- Full Report balances now include the refund minus line: `GET /reports/tech/:id` and `/reports/roster/:id` `all_time_balance.unpaid`, and `GET /payroll/tech-report/:userId` `all_time_balance` (a7d45a5). The tech-report all-time query also stopped multiplying sums (one join of earnings x bonuses x deductions). Staging: Tess 49.60 on all of them and /payroll/unpaid; roster TEST Roster Offer 588 = pay card.
- Card fee after refund tested: TEST JOB-00070, Card fee set to 3% for the test (restored to 0%), $200 card then $50 refund: Tess's cut $57.60 (fee stays $6 on the full $200; fee on the net would be $58.20). Full refund (JOB-00069): her cut is $0.
- Test data left on staging: JOB-00068 (holding, refunds $50 on 12/16 and $20, Tess -$8 line), JOB-00069 (fully refunded card, holding), JOB-00070 (partial card refund, holding); TEST customers RefundQA, CardFeeQA, CardFeeQA2.
- Scope: only money-collected reports moved to the refund day. Earnings/profit views (job report, pay card Sales/Earnings for a date range) still show the job's own week with the lower amount.

## 2026-12-16 David's 102: job source hidden from techs
- Job Report tab: the job source badge, Source Cost line and Source total show only with `see_source_rates`; `GET /payroll/job-report` strips `job_source`, `source_cost`, `total_source_cost` otherwise. `GET /payroll/tech-report/:id` and `/reports/tech|roster/:id` drop `job_source` without `see_job_source`. `/reports/earnings[/export]` source rows only with `see_source_rates`.
- Note: Net Profit, Tech and Company still show, so a person who sees all three could work out the source cost by subtraction.
- VERIFIED staging web: owner sees Source, TEST technician does not.


## 2026-12-15 David's 102 group B
- Android ActorReportScreen: period row moved into the list (Day / Week / Month / Custom with date pickers), Export (PDF/CSV to Downloads) and Send (email / text) for tech, roster and source statements. Source = the new settlement layout (see reports.md "David's 102 group B"): direction cards, per-job who collected, paid marks (`settle_sources` + `see_source_rates`).

## 2026-12-16 David's 102 group D (items 12-16)
- Overview tab: new "Who owes whom" card (web PayrollOverviewTab BalancesCard, Android OverviewTab BalancesCard) from `GET /reports/balances?from&to` (needs reports view + `financial_reports`). Two boxes, This period and All time: "We owe" (red) and "Owed to us" (green), then one row per party (team tech, roster tech, source, partner) with the amount and the period line. Sources only with `see_source_rates`, partners only with `partners_settle`. Not settled amounts only.
- Overview Source Cost stat shows only with `see_source_rates` (both apps). `GET /payroll/summary` drops source rows and `total_source_cost` without it; `/payroll/profit-by-source` drops `total_source_cost`.
- Salary note: salary is prorated by days (a full 31-day month of a $3,000 monthly salary reads $3,057.53). Unchanged, flagged to David.

## 2026-12-16 David's answer 3 and 6: fixed $ add-ons, subcontractors (web + Android)
- Pay settings (web TechPaySettingsModal, Android TechPaySettingsScreen): new "When a job has a fixed tech $, also pay": Commission on top (commission pay types), Hourly pay on top (hourly pay types). Default on. Saved by `PUT /payroll/tech-settings/:userId` (fixed_add_commission, fixed_add_hourly; users columns, migration 0070).
- Subcontractor: the rate is "% of the job after parts and fees" (was % of gross). The sub runs the same split as a roster tech: parts (company, tech and source), card fees and other fees come off first. Toggle "With a fixed $ on a job, add his % on top".
- Tech and roster statements: parts the job source paid show as company parts (parts_company includes parts_source); the source statement keeps them as "Your Parts".

## 2026-12-16 David's split rule (staging: backend 455bb3b, web ab313c5, Android c6aacd4)
- splitMoney: fees per payer (fees_company / fees_tech / fees_source, stored on tech_earnings.fees_tech / fees_source). tech_reimbursement = tech parts + tech fees; source_reimbursement = source parts + source fees.
- Mixed-buyer parts or fee override: each payer gets back what they reported, the company takes the gap (can be below zero). parts_override_mixed flag removed.
- Tech / roster balance sheet uses reimbursement_amount (parts + fee paybacks). Note: per-tech deduct_parts / deduct_fees switches still exist.

## 2026-12-16 David: keep the deduct parts / deduct card fees switches, on by default
- Each team member's pay settings keep "Parts" and "Card fees" switches (users.deduct_parts / deduct_fees). On = parts / card fees come off before the tech's %. Default on everywhere: DB column default true (migration in db/migrations.js), split.js treats a missing value as on, web TechPaySettingsModal and Android TechPaySettingsScreen read anything but false as on. Roster techs have no switch and are always on.
- Checked on staging 2026-12-16: all 13 team members read on/on. No code change was needed.
- With a switch off, the tech's % base keeps parts / fees and the tech still gets back what they paid (payback rule).

## 2026-12-16 David: deduct parts / card fees switches, who has them
- Team members (W-2 employees) only: "Before the commission is worked out, take off: Parts / Card fees" in pay settings (web TechPaySettingsModal, Android TechPaySettingsScreen), shown for commission pay types, set per tech by the owner (accounting_earnings full + adjust_pay) to match that tech's agreement. On = parts / fees come off before the tech's %; off = the tech's % is from the total sale.
- Roster techs, subcontractors and partners: no switch, parts and fees always come off the top. Subcontractors: the switches sit inside the employee-only section on both apps, and split.js runs subs as 'roster', which ignores deduct_*. Partners: partnerSplit has no such input.
- Edge case, switch off and the tech bought parts or paid a fee himself: he gets back exactly what he paid, and his % is from the total sale. So he keeps the same as when the company buys the parts, never more. Checked offline with utils/split.js ($1,000 job, 30%, $100 parts, $30 card fee, both switches off): company buys -> tech $300; tech buys -> $300 pay + $130 back = $430, keeps $300 after his own spend; company $570 both ways. Switches on: $261 both ways, company $609. No double pay. No code change.

## 2026-12-17 Company Operations Report matches Uleadz (backend dd82c32 5b3bbf6 4004f17)
- Lists source jobs too (was own jobs only); partner jobs stay in the partner settlement. Jobs with no source type are no longer dropped.
- New columns: Source and Source Total (CSV, HTML, PDF). Fees and parts come from the job's split, the same numbers as the tech, roster and source reports (was $0 fees).
- PDF: empty payment and source columns are left out; long names wrap.
- By Ad Channel is now "By Ad Channel / Job Source" (backend 7b478c1): a job with no ad channel that came from a job source counts under the source name, not "Direct". Staging Nov-Dec: TEST Lead Source 8, TEST Markup Source 1, TEST Source (Claude compare) 6, Direct 59 (74 jobs, same total).
- Tech and roster statements: the Fees column falls back to the closing's card fee for jobs closed before the money batch (showed $0).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Own-only (accounting Own): no Company Overview card, no balances card; the list is titled "My Pay". Reimbursements: his own.
- Export is now a PDF or CSV choice, shown only with "Export (PDF / CSV)".

## 2026-12-18 roster pay statement: Report link + Zelle claims (David)
- Roster pay statement (web /reports/roster/:id, Android By Tech > roster): **Report link** button, and a "Zelle payment pending" card with Confirm / Reject for the tech's "I paid with Zelle". Pending jobs show "Pending (Zelle)" instead of the Paid switch. GET /reports/roster/:id now returns payment_claims and jobs[].pending_payment. Details in roster-techs.md.

## 2026-12-18 batch 2 (David) - staging
- **Period:** the Period dropdown (Today / This Week / This Month / Custom Range) is replaced by the shared chips Today, This Week, Last Week, This Month (default), Last Month, YTD, Custom (`payroll-period-chips`). Every chip sends its own from/to to GET /payroll/summary and /payroll/job-report (the server only knows a few period names). Mark Paid uses the range shown. Android PayrollScreens uses the same REPORT_CHIPS list.
- **Team pay statement** (web /reports/team/:id, Android By Tech > team member): **Report link** (same button as the roster statement, team-link routes `GET /roster-pay/team-link/:userId`, `POST .../new`) only when `actor.worker_type === 'subcontractor'` (1099); pending Zelle cards from `payment_claims` with Confirm / Reject (`/roster-pay/claims/:id/confirm|reject`); per-job Paid switch shows the server's 409 ("This job is in a Zelle payment waiting for you...") as a message.
- **Changes after paid** card (`carried-card`) on both statements when GET /reports/roster/:id or /reports/tech/:userId returns `carried`: each line ticket, customer, reason, +/- amount (+ = the tech owes more, - = the company owes the tech), total "Carried to the next pay".
- **Balance direction:** the statement's REPORT BALANCE says "Tech owes the company $X" / "Company owes the tech $X" / "All settled" (`tbs-direction`).
- Reports > Technician reports lists the same people as By Tech (see reports.md).

## 2026-12-23 David: closed-job pay fix (staging only)
- A paid job moved to someone else: the paid mark never carries. The old tech's payment stays in the period it was paid, and their next pay shows **"Job moved to NAME, JOB-x"** (`moved-line`) taking back exactly what was settled (pay and money they held). It counts in balance owed and all-time unpaid; Mark Paid settles it.
- **Let them keep it** (`keep-moved` on Android; button on the moved line on web; accounting earnings Full) asks "Let them keep the money?" and calls `POST /payroll/earnings/moved/:id/keep`: the line goes, nothing is taken back. 409 when already kept or already settled.
- If the job moves back to them before the line is settled, the line goes and the job reads paid again. After it was settled they earn it fresh, unpaid.
- Job Report, Tech report and Profit by source count jobs by close date (`COALESCE(jobs.closed_on, finish day)`).

## 2026-12-23 David ("Yes"): the pay card says who owes whom, like the tech report (staging only)
- `GET /payroll/summary` adds `settle: { total, direction, text, period_unpaid, carried }` per team member and roster tech (not sources). It is the tech (or roster) report's `open_balance` for the same dates (`utils/roster-pay.js openFor`): pay minus the money the tech holds for the company, plus changes on paid jobs. `total` + = the tech owes the company, - = the company owes the tech.
- Overview tech card (`pay-card-owed`, `pay-card-owed-label`) and the By Tech row show the amount with "owes the company" (green, owed to us), "the company owes" (red) or "even", the same colors as the Who owes whom card. A small "Pay only $X" line shows the old pay-only `balance_owed` when it differs. Sources keep the old balance and "balance owed" / "owed".
- `balance_owed` is unchanged in the response (Mark paid and other readers). Pending bonuses and deductions are not in the report's open balance, so they are not in the card amount; they still show in the Bonuses / Deducts boxes.
- Case it fixes: a tech holding $1,160.25 of the customer's money plus a paid job moved away read "company owes $261.75" on Payroll while the tech report said the tech owes $1,285.25. Now the card shows the report number (contract test closed_job_pay_1223 "Payroll card" checks card = report).
- The Who owes whom box on the same Overview (`GET /reports/balances`) now uses the same report number for team and roster techs (period and all time), so the box and the card agree. Sources and partners unchanged. The "All time unpaid" line under the card is still pay only (all dates, `/payroll/unpaid`).
- Checked on staging 2026-12-23 (This Month): web and Android cards = server for all 10 team and roster rows; TEST technician reads $207.60 "owes the company" with "Pay only $82.40" (was $82.40 "balance owed"); the box reads "They owe $207.60".
