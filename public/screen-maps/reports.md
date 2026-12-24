# Screen Map, Reports

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `reports` |
| `display_name` | Reports |
| `surfaces` | android, web |
| `route_android` | `reports` → `ReportsScreen` (ReportsScreen.kt, 168 lines) + `TimesheetReportScreen` |
| `route_web` | `/reports` → `Reports` (Reports.jsx, 597 lines) + actor pages `/reports/team/:userId` (TeamReport.jsx), `/reports/roster/:id` (RosterReport), `/reports/source/:id` (SourceReport) |
| `primary_actors` | owner, manager |
| `purpose` | Business reporting. **Divergent by surface:** web is a 4-tab analytics module (Revenue / Job Sources / Timesheets / Partners) with date-range controls, partner report send, and per-actor pay statements that can be sent as a shareable hosted report; Android is a single dashboard-style screen (revenue / jobs / calls / top-techs / sources cards) with three CSV exports and a timesheet shortcut. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#52 (web build OK, not click-tested yet), QA#53 (tested on web (web panel); Android not tested yet (emulator sign-in pending)), QA#54 (tested on web; server half needs deploy). Prior: 2026-12-04 · re-verified vs staging code (QA pass). QA items added: #52, #53, #94 (all OPEN). Partners tab now reads `/reports/partner` (P2.34). Prior: 2026-07-06 · P2.1h/F9: web `/reports` (+ `/reports/team|roster|source/:id`) now route-gated by `RequirePermission section=reports level=view` (mirrors the backend guard) — a technician (`reports:none`) hitting the URL directly gets a clean "Access denied" panel instead of the shell firing failing 403 fetches; Sidebar + mobile BottomNav hide the Reports item via `can(reports,view)`. Prior: 2026-06-07 · Granular permissions Phase 2 Batch 2c: all report reads now require `reports:view` (dashboard/revenue/jobs/calls/exports + actor reports tech/roster/source/partner + the `/*/send` distribution + network `/report[/send]`). Inline owner/admin/manager checks replaced by `hasPermission(reports,view)`. Carve-out: `GET /reports/tech/:userId` still allows a user to read their OWN report at `reports=none` (`req.userId===:userId`). `/earnings` + `/earnings/export` stay `accounting_earnings:view` (2a). **`/reports/self` is a COMPANY report (fetchSelfReportData by company_id), not per-user — now `reports:view` (was owner/admin).** Prior: 2026-05-31 Stage-1 audit, 79940c8. |

### load_sequence
**Web:** per-tab, Revenue `GET /reports/revenue?from&to`; Sources `GET /sources/report?date_from&date_to`; Timesheets `GET /timesheets/report?start_date&end_date&user_id`; Partners `GET /network/connections` then `GET /reports/partner/:connectionId?from&to` (P2.34 settlement; was `/network/connections/:id/report`). Actor pages: `GET /reports/{tech|roster|source}/:id?from&to` → `{actor, summary, jobs, bonuses, deductions, all_time_balance}`. **Android:** `GET /reports/dashboard` + `GET /sources/report` on mount.

### entry_points
- Both: More/Settings → Reports. Web actor pages reached from Payroll drill-down (`/reports/team/:userId` etc.).

---

## ACTIONS

---

### `reports.revenue-report`
- **label:** Revenue
- **section:** report-types
- **actors:** owner, manager
- **purpose:** Revenue by period + payment-method breakdown.
- **visibility:** web Revenue tab; Android Revenue card.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web `GET /reports/revenue?from&to` (rows `{period, cash, check, card, online, total, payment_count}`); Android `GET /reports/dashboard` (revenue block: this_month / last_month / today)
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Revenue KPIs + per-period table (web) / 3 totals (Android).
- **failure_modes:** none.
- **parity:** DIVERGENT, web uses `/reports/revenue` with date range and a per-period table; Android reads the dashboard revenue block (no date range, no table).
- **status:** OK
- **status_note:** n/a
### `reports.sources-report`
- **label:** Job Sources
- **section:** report-types
- **actors:** owner, manager
- **purpose:** ROI by job source (network / source contacts / ad channels).
- **visibility:** web Sources tab; Android Sources card.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /sources/report?date_from&date_to` → `{network, external_contacts, own_company}`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Source rows with jobs / revenue / allocation %.
- **failure_modes:** none.
- **parity:** PARTIAL, same endpoint both surfaces; web adds a CSV export + date range, Android renders a grouped card (and ignores date range).
- **status:** PARTIAL (QA#94, 2026-12-04, OPEN)
- **status_note:** Android calls `getSourceReport()` with no dates (ReportsScreen.kt:27). Std: W.
### `reports.timesheets-report`
- **label:** Timesheets
- **section:** report-types
- **actors:** owner, manager
- **purpose:** Clock-in/out hours by technician.
- **visibility:** web Timesheets tab; Android "Timesheet Report" shortcut card → `TimesheetReportScreen`.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /timesheets/report?start_date&end_date&user_id?`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Per-tech summary + detail rows.
- **failure_modes:** none.
- **parity:** PARTIAL, web has it as a tab with a tech filter + CSV export; Android routes to a dedicated `TimesheetReportScreen`.
- **status:** OK
- **status_note:** n/a
### `reports.partners-report`
- **label:** Partners
- **section:** report-types
- **actors:** owner, manager
- **purpose:** Per-partner revenue/earnings over the period.
- **visibility:** web Partners tab only.
- **precondition:** active connections.
- **confirm:** n/a
- **route_chain:** `GET /network/connections` (list) → `GET /reports/partner/:connectionId?from&to` (`{summary, we_sent, they_sent}`, P2.34 settlement; Reports.jsx:157). _Was the legacy `/network/connections/:id/report`._
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Partner summary + per-job earnings.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android surfaces partner reports in the Network module (`PartnerReportScreen`), not the Reports screen.
- **status:** OK
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#53 fixed in code 2026-12-04 (not yet deployed): Android and the web Network panel use /reports/partner; tested on web (web panel); Android not tested yet (emulator sign-in pending). QA#53 (2026-12-04, OPEN): Android and the web Network page still use the legacy report, so partner totals differ by screen. Std: `/reports/partner` on both.
### `reports.jobs-calls-toptechs`
- **label:** Jobs / Calls / Top Technicians cards
- **section:** report-types
- **actors:** owner, manager
- **purpose:** At-a-glance jobs, calls, and top earners.
- **visibility:** Android Reports screen only.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /reports/dashboard` (jobs / calls / top_techs blocks)
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Jobs/Calls/Top-Techs cards.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY, web shows these on the Dashboard, not in Reports.
- **status:** OK
- **status_note:** n/a
### `reports.date-range`
- **label:** Date range (chips + From/To)
- **section:** controls
- **actors:** owner, manager
- **purpose:** Scope every web report tab.
- **visibility:** web only (chips: This Week / This Month / Last Month / YTD / Custom + date inputs).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** re-issues the active tab's GET with `from`/`to`
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Reports rescoped.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android Reports has no date-range control (uses dashboard defaults); the period concept appears only on the web actor pages (their own chips).
- **status:** PARTIAL (QA#94, 2026-12-04, OPEN)
- **status_note:** Missing on Android. Std: W.
### `reports.csv-export`
- **label:** Export CSV
- **section:** controls
- **actors:** owner, manager
- **purpose:** Download a report as CSV.
- **visibility:** web per-tab buttons + actor-page Export menu; Android per-card download icons.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /reports/revenue/export`, `GET /reports/jobs/export`, `GET /reports/earnings/export`, `GET /sources/report/export`, `GET /timesheets/report` (csv); partner CSV is client-built.
- **request_body:** n/a
- **side_effects:** file download.
- **end_state:** CSV saved (web download / Android Downloads).
- **failure_modes:** none.
- **parity:** PARTIAL, both export CSVs (web per-tab; Android per-card revenue/jobs/earnings).
- **status:** PARTIAL (QA#94, 2026-12-04, OPEN)
- **status_note:** Android sends no from/to (ReportsScreen.kt:28-30, CrmRepository.kt:1265-1267), so B defaults to the last 30 days (reports.js:365-366) while the cards say This Month. Android has no timesheet CSV. Std: W.
### `reports.actor-pay-statement`
- **label:** Actor pay statement (TeamReport / RosterReport / SourceReport)
- **section:** statements
- **actors:** owner, manager
- **purpose:** A per-tech/roster/source pay statement: jobs table, compensation summary (net pay = period tech profit + bonuses − deductions), all-time balance.
- **visibility:** web pages (`/reports/team/:userId` etc.), reached from Payroll drill-down.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /reports/tech/:userId` | `/reports/roster/:id` | `/reports/source/:id` | `/reports/self` | `/reports/partner/:connectionId` (all with `from&to`)
- **request_body:** n/a
- **side_effects:** read-only over `tech_earnings` + bonuses/deductions.
- **end_state:** Pay statement.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android's per-tech report lives in the Payroll module (`/payroll/tech-report/:userId`), not these `/reports/*` actor pages.
- **status:** OK
- **status_note:** Period chips per page; jobs table is a fixed 7-column "essentials" set.

### `reports.actor-report-send`
- **label:** Send Report (actor pay statement)
- **section:** statements
- **actors:** owner, manager (or self)
- **purpose:** Email/SMS a shareable hosted pay statement to the actor.
- **visibility:** web actor pages (SendReportModal).
- **precondition:** `from`/`to` set.
- **confirm:** send modal (recipient email/phone).
- **route_chain:** `POST /reports/tech/:userId/send` (+ `/roster/:id/send`, `/source/:id/send`, `/self/send`, `/partner/:connectionId/send`)
- **request_body:** `{ from, to, ...recipients }`
- **side_effects:** role-gated (manager, or self for own tech report → 403 otherwise); `dispatchReport(...)` builds the report, mints a `report_share_tokens` hosted view, generates a PDF, and emails (office + optional recipient).
- **end_state:** Report dispatched.
- **failure_modes:** `400` when `from`/`to` missing; `403` for a non-manager sending another user's report.
- **parity:** WEB-ONLY, Android Reports has no actor-statement send (no `report_share_tokens` flow).
- **status:** OK
- **status_note:** n/a
### `reports.partner-send`
- **label:** Send Partner Report
- **section:** statements
- **actors:** owner, manager
- **purpose:** Email a partner their revenue report (PDF).
- **visibility:** web Partners tab (after loading a partner report).
- **precondition:** a partner report is loaded.
- **confirm:** send modal (optional partner email).
- **route_chain:** `POST /network/connections/:id/report/send`
- **request_body:** `{ date_from, date_to, recipient_email? }`
- **side_effects:** always emails a PDF to the office; optionally to the partner address.
- **end_state:** Partner report sent.
- **failure_modes:** none observed.
- **parity:** WEB-ONLY (on this screen), Android's partner reporting is in the Network module's `PartnerReportScreen`.
- **status:** OK (QA#52, QA#54 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#52, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#52 fixed in code 2026-12-04 (not yet deployed): web partner send uses /reports/partner/:id/send; web build OK, not click-tested yet. QA#54 fixed in code 2026-12-04 (not yet deployed): B buildReport and web Network read "accepted"; tested on web; server half needs deploy. The tab shows the `/reports/partner` settlement (Reports.jsx:157), but Send calls `networkApi.sendConnectionReport` (Reports.jsx:560), the legacy PDF, which also prints no split (QA#54, network.js:400). Fix: `POST /reports/partner/:connectionId/send` (reports.js:1535).
---

## SCREEN-LEVEL DRIFT FLAGS

- **Reports is heavily divergent**, web is a 4-tab analytics module (date range, partner reports, per-actor pay statements with shareable hosted send via `report_share_tokens`); Android Reports is a single dashboard-style screen (revenue/jobs/calls/top-techs/sources cards) with three CSV exports and a timesheet shortcut.
- **Web-only:** date-range controls, Partners tab, actor pay statements (`/reports/{tech,roster,source,self,partner}`), and the actor-report send (`report_share_tokens`). **Android-only:** the jobs/calls/top-techs dashboard cards in Reports.
- **Two homes for per-tech reports**, web `/reports/team/:userId` (Reports module) vs Android `/payroll/tech-report/:userId` (Payroll module); different endpoints, different shapes.
- **`report_column_preferences` UI is UNVERIFIED**, the table + endpoints exist (per-actor-type visible_columns), and the actor jobs table is a fixed 7-column set, but no audited screen sets column preferences this pass (`SendReportModal`/`ExportReportMenu` internals not read). Likely read server-side for PDF/CSV column sets; the setter UI is unconfirmed.
- **UNVERIFIED:** `SendReportModal` / `ExportReportMenu` exact request bodies; whether `report_column_preferences` is settable anywhere; Android `TimesheetReportScreen` specifics.
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#52 (web build OK, not click-tested yet), QA#53 (tested on web (web panel); Android not tested yet (emulator sign-in pending)), QA#54 (tested on web; server half needs deploy).
- **2026-12-04 QA pass (all OPEN):** QA#52 (web partner Send emails the legacy PDF), QA#53 (partner totals from different endpoints), QA#94 (Android: no Sources date range, CSVs default to 30 days, no timesheet CSV).

## 2026-12-11 batch (G7)
- **QA#94 FIXED (Android):** Reports has the web period chips (This Week, This Month, Last Month, YTD, Custom with the Monday picker); the Sources report and every CSV export (revenue, jobs, earnings) send that from/to, and a line shows the period (cards were This Month while the CSV was the server's last 30 days). Timesheet Report has an Export CSV button (GET /timesheets/report?format=csv, same file as web). VERIFIED: Last Month = Nov 1 to Nov 30, 2026; revenue CSV saved to Downloads.

## 2026-12-15 refund rule (David: "reports count a refund on the day it happens")
- **what:** revenue now counts each payment at its full amount on the day it was taken and each refund as a minus on the day it was given back (`payment_refunds.refunded_at`). Refunds recorded before that table existed (refund_amount with no refund rows) count on the payment's own day. Fully refunded payments (status `refunded`) now count too (plus and minus), instead of vanishing.
- **where:** `utils/money-ledger.js` `moneyLedgerSql()`, used by `GET /reports/dashboard` (revenue block), `GET /reports/revenue`, `GET /reports/revenue/export`, and `GET /payments/summary` (which before ignored refunds entirely). `payment_count` counts payments only.
- **not changed:** per-job collected totals (tech/roster settlement in /reports/earnings), job gross and earnings still use money kept on the job (amount - refund_amount).
- **tested (staging):** refund dated 12/16 shows as cash -50.00 on 12/16 with payment_count 0; December totals equal across /reports/revenue, /payments/summary and the payments list ($6,172). Backend ba1862b.

## UPDATE 2026-12-15
- Web Job Sources tab shows only with the `see_source_rates` switch; the server refuses `/sources/report` without it. Source settlement Send needs `settle_sources`.
- Partner report: `GET /reports/partner/:connectionId` now returns `waiting[]` (jobs still waiting for one side, not in the balance). Web Partners tab and Android partner report list them. 2026-12-15.


## 2026-12-15 David's 102 group B: source statement (web + Android)
- `GET /reports/source/:id?from&to` per job: ticket, their ticket (jobs.source), customer, date, total, parts, payments with who collected each (Us / Source), card fees, rate, their share (tech_earnings.source_cost), what the source collected, balance (+ we owe the source, - the source owes us, after the paid mark), Settled. Plus `all_time_balance {unpaid, paid, unsettled_jobs}`. No tech name or pay anywhere (screen, PDF, CSV, email, SMS link page).
- `POST /reports/source/:id/settle {job_ids | from,to, paid}` marks jobs paid / not paid (tech_earnings.source_paid, source_paid_at, source_paid_amount = the balance at that moment). Needs reports view + `settle_sources` + `see_source_rates`.
- Web SourceReport: period chips + Custom range, This period and All time cards with direction (red we owe, green they owe), per-job checkboxes, Mark N paid / Mark not paid / Mark all paid, Export (PDF/CSV), Send Report (email or text, `settle_sources`).
- Android ActorReportScreen (Payroll, Full Report on a source): same cards, rows, checkboxes and buttons; Day / Week / Month / Custom; Export PDF/CSV saved to Downloads; Send dialog (Email / Text / Both, PDF or CSV). Tech and roster statements get the same Export and Send (reports view).
- PDF: landscape, rows grow for long cells, negatives as -$.
- VERIFIED staging: TEST Source (Claude compare) Dec: JOB-00092 $300 (Card $100 us, Cash $200 source) share $30 → source owes $170; period -$70. Mark paid/unpaid on web and Android; export and email to the test inbox from both; tech and dispatcher 403 on report and settle.

## 2026-12-15 David's 102 group C (item 11): partner report parts and fees
- `GET /reports/partner/:id` rows now carry `parts`, `parts_paid_by` (Us / Partner), `fees` (card fee), `fees_paid_by` (Us / Partner / Half each / By the split %), from our side. Replaces `parts_company` / `parts_tech`, which matched 'company'/'tech' while partner closings store 'sender'/'receiver', so they always read 0. PDF, CSV and HTML use the new columns.
- Web Reports > Partners rows: "Total · Parts $X (who) · Card fee $Y (who)"; CSV adds Parts, Parts Paid By, Card Fee, Card Fee By and uses the real total. Android partner report (Network > partner > Partner Reports) shows the same line.
- VERIFIED staging: TEST Partner Co (p87) JOB-00035 "Parts $100.00 (Partner) · Card fee $30.00 (Half each)" on web (Playwright) and Android (emulator).

## 2026-12-16 David's 102 group D (items 12-14)
- Tech statement (web TeamReport `/reports/team/:userId`, Android ActorReportScreen tech, PDF/HTML): a Salary card / "Salary for these dates" line for salary and salary-plus-commission pay types; `GET /reports/tech/:id` returns `salary {amount, base_salary, pay_period, pay_type}` and `summary.salary_amount` (same number as Payroll).
- A tech can open their OWN web statement: `/reports/team/:userId` route is gated with `RequirePermission section=reports selfParam=userId` (self passes, others still "Access denied"; `/reports` itself still denied).
- Android tech and roster statements: Export (PDF/CSV to Downloads) and Send, same as source (ActorReportTools).

## 2026-12-16 David's 102 items 20, 23, 24
- Source statement: "Your Parts" column (parts the source paid, owed back) adds to what we owe them; closing message adds "Your parts (we pay you back)".
- Partner report: parts paid by shows "Us X / Partner Y" when both sides bought parts from the list.
- Tech, roster and source statements mark a job with a custom split: ticket "JOB-xxxxx (custom split)".

## 2026-12-16 David's answer 6
- Tech and roster statements show parts the job source paid as company parts (Balance sheet "Parts (Co)"); the source statement shows them as the source's parts.
- JOB-00035 recomputed on staging under the item 23 rule: $435 / $535 (partner bought the $100 of parts). Partner report reads the stored numbers.

## 2026-12-16 David's split rule (staging: backend 455bb3b, web ab313c5, Android c6aacd4)
- Source statement: "Your Parts/Fees" (source_parts = parts_source + fees_source) on screen, HTML and PDF; closing message "Your parts and card fees (we pay you back)". Web SourceReport: "their parts / card fees back".
- Tech / roster balance: parts and card fees they paid are paid back (reimbursement_amount).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Every export (Revenue, Sources, Partner, Timesheets, and the tech / roster / source / self report menus) offers Download PDF or Download CSV and shows only with "Export (PDF / CSV)". Server: the export routes and `format=pdf|csv|html` return 403 without it; PDFs are built from the same rows as the CSV (`utils/table-export.js`).
- Leads nav item shows only for people who see all jobs (`GET /leads` and `/bookings` return empty otherwise).
- Revenue tab (and its export) shows only with "Financial reports" (`/reports/revenue` refuses without it); the screen opens on the first tab the person can see. Android: Revenue card hidden the same way.
- Timesheets report (`GET /timesheets/report`, its PDF/CSV) now follows reports View per person; it was owner/admin/manager role only, so a dispatcher saw the tab and got "Access denied". Backend 43d13fd.
- Android parity for every item above: android 915bb4f (ExportChoiceButton: Download PDF / Download CSV, saved to Downloads with the right type). VERIFIED on emulator: TEST tech (own Home, My Truck only, Call Log + Messages only, My Pay, no exports, no Leads) and TEST dispatcher (Leads, CSR Stats/Numbers/Live Queue, Jobs export PDF = real %PDF file).
- Android f60c976: Top Technicians export shows only with accounting View, Job Sources export only with See source rates (server rules).

## 2026-12-18 batch 2: one period chip list + Technician reports + web/Android parity (David) - staging
- **Period chips (everywhere):** Today, This Week, Last Week, This Month, Last Month, YTD, Custom. Weeks Monday to Sunday: This Week = this Monday to today, Last Week = last Monday to last Sunday, This Month = the 1st to today, Last Month = the whole last month, YTD = Jan 1 to today, Custom = date pickers. One helper: web `src/lib/reportPeriods.js` + `components/PeriodChips.jsx`; Android `REPORT_CHIPS` / `reportPeriod` in ReportsScreen.kt, reused in PayrollScreens. Used on Reports (default This Month), Payroll (default This Month), roster statement and team statement (default This Month), source statement. This Quarter / This Year chips are gone from the statements (YTD replaces This Year).
- **Technician reports** (web tab "Technician reports", `tech-reports`; Android a section): every team member and roster tech for the picked dates (GET /payroll/summary with from/to, job sources left out), name, Roster or Team, jobs count, amount owed to the tech; a row opens that person's own statement (web /reports/team/:id or /reports/roster/:id; Android the By Tech actor report). Shown with accounting View (the server refuses the summary without it). There is no "1099" tag: the summary has no worker_type.
- **Web gained (from Android):** tab "Jobs and Calls" (GET /reports/dashboard?from&to): Jobs card (Total, Completed, Cancelled, Rate, Export = /reports/jobs/export), Calls card (Total, Missed), Top Technicians (top 5 by completed jobs, Export = /reports/earnings/export, only with accounting View). Job Sources grouped like Android: Network Partners, Source Contacts, Ad Channels, each row with revenue, jobs, avg ticket, allocation %.
- **Android gains (from web, built by the Android helper):** Revenue tiles (Total Revenue, Payments, Cash, Card + Online) with the period, the Partners report (per partner settlement, export, send), Technician reports.
- Web Reports tabs now: Revenue, Jobs and Calls, Technician reports, Job Sources, Timesheets, Partners (each shown only with the permission its server route needs).

## 2026-12-23 David: closed-job pay fix (staging only)
- Every money report counts a closed job on its **close date** (jobs.closed_on): earnings rows, tech / roster / source / partner pages, PDFs, CSV, pay link, Mark Paid by date range. Refunds still count on the refund day. Calendar and Jobs schedule views keep the scheduled date.
- Partner report: jobs by `COALESCE(close date, approval day)`. New `taken_back` list and `taken_back_owed` (+ = the partner owes you): jobs the sending company took back, with money the partner had collected.

## 2026-12-23: partner report "Taken back" list (web + Android)
- `GET /reports/partner/:connectionId` already returned `taken_back[]` and `taken_back_owed` (jobs the sending company took back; + = the partner owes you, - = you owe the partner). Neither app showed them. Now both list them under the waiting jobs: "JOB-x · title · taken back by you|your partner · they owe you $X | you owe them $X | nothing owed", plus a total line "They owe you $X for jobs taken back". Not added into the net balance headline. Web testids `partner-taken-back`, `partner-taken-back-total`; Android testTags the same.
