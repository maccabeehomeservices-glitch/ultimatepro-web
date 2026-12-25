# Screen Map, Dashboard

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `dashboard` |
| `display_name` | Dashboard |
| `surfaces` | android, web |
| `route_android` | `dashboard` → `DashboardScreen` (DashboardScreen.kt, 414 lines) |
| `route_web` | `/dashboard` → `Dashboard` (Dashboard.jsx, 545 lines) |
| `primary_actors` | office, owner, tech |
| `purpose` | The home screen / morning briefing: KPI tiles (revenue, jobs, calls, 2nd-chance), a 2nd-chance follow-up nudge, memberships-due-soon, a live job/tech map, the active-jobs list (web), clock in/out, and the Paste-Ticket fast path to a new job. |
| `last_verified` | 2026-12-23 · Text size fit (David, Fold7 with phone text raised: "the word shouldn't break"): stat card numbers and labels, the greeting lines and the bottom menu labels stay on one line and shrink just enough to fit (FitText; each set shrinks together so the sizes match), never wrapped or cut. Android: KPI card is at least 84 dp tall (was fixed 84 dp, which cut labels); bell badge count stays inside the badge. Web: same FitText; stat cards no longer push the page wider than the phone; job numbers in pop-ups (JOB-00154) no longer split at the dash. No buttons, routes or side effects changed. Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): partly fixed: QA#27 (still open: title gap and bell badge position still open (need an on-device look)). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Corrected the 2nd-Chance row (was marked MATCH; Android reads a field B does not send, QA#78 BROKEN). Added QA#27, QA#85, QA#115 (all OPEN). Cleaned the duplicate status line on membership-viewall (FIXED, P2.12). Prior: 2026-06-07 · "View all" on the **Memberships Due Soon** card now navigates to `/settings/membership-plans` (was `/memberships` → 404 redirect). NOTE: no dedicated enrolled/due-soon memberships list page exists — it lands on plan management. Prior: 2026-05-31 Stage-1 audit, 9366abe. |

### load_sequence
**Web** (Dashboard.jsx 183–194): `GET /reports/dashboard`, `GET /jobs?status=scheduled,en_route,in_progress,unscheduled,follow_up&page=1&limit=50`, `GET /gps/live`, `GET /memberships/due-soon`, `GET /timesheets/status`. Auto-refresh all every **60 s**. **Android**: `DashboardViewModel.load()` → `GET /reports/dashboard`; `MapViewModel` job/tech pins; `MembershipViewModel.loadDueSoon()` → `GET /memberships/due-soon`; `TimesheetViewModel.loadStatus()` → `GET /timesheets/status`; `getNotificationUnreadCount()` → `GET /notifications/unread-count` (poll **30 s**); map + due-soon + timesheet refresh on `ON_RESUME`.

### entry_points
- Both: app launch / bottom-nav "Dashboard" tab (start destination).

---

## ACTIONS

---

### `dashboard.refresh`
- **label:** Refresh
- **section:** top-bar
- **actors:** office, owner, tech
- **purpose:** Re-pull dashboard data on demand.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** re-issues the load_sequence GETs (no new endpoint)
- **request_body:** n/a
- **side_effects:** `read-refresh` (no writes)
- **end_state:** Fresh data.
- **failure_modes:** none
- **parity:** PARTIAL, web auto-refreshes every 60 s + a manual button; Android refreshes on `ON_RESUME` + a manual `vm.load()` + a 30 s notification-count poll.
- **status:** OK
- **status_note:** n/a
### `dashboard.clock-toggle`
- **label:** Clock In / Clock Out (🕐 / AccessTime chip)
- **section:** top-bar
- **actors:** tech, owner
- **purpose:** Start/stop the technician's work-hours timesheet.
- **visibility:** always
- **precondition:** n/a
- **confirm:** Android shows a Clock-In / Clock-Out confirm dialog (Clock-Out shows elapsed time); web toggles directly (no confirm).
- **route_chain:** `POST /timesheets/clock-in` · `POST /timesheets/clock-out` (status from `GET /timesheets/status`)
- **request_body:** none
- **side_effects:** opens/closes a `timesheets` row; sets `clock_in_at`/`clock_out_at`.
- **end_state:** Clocked in/out; snackbar.
- **failure_modes:** none observed.
- **parity:** PARTIAL, Android adds confirm dialogs + a live elapsed-minutes counter; web is a one-tap toggle.
- **status:** OK
- **status_note:** n/a
### `dashboard.notifications`
- **label:** Notifications bell (unread badge)
- **section:** top-bar
- **actors:** office, owner, tech
- **purpose:** Open the notifications screen; badge shows unread count.
- **visibility:** Android top bar (always). On web the bell lives in the shared `Layout` top bar, **not** in the Dashboard page itself.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /notifications/unread-count` (badge, poll 30 s) → navigate `notifications`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Notifications screen.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY (on this screen), web surfaces notifications via the Layout shell, not the Dashboard component.
- **status:** PARTIAL (QA#27, cosmetic)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#27 partly fixed in code 2026-12-04 (not yet deployed): Android "-$0.00" fixed; still open: title gap and bell badge position still open (need an on-device look); not tested on Android yet (emulator sign-in pending). **2026-12-04 QA pass:** **QA#27 (OPEN, low):** Android layout gap above titles, bell badge position, and "-$0.00".
### `dashboard.kpi-cards`
- **label:** KPI tiles
- **section:** stats
- **actors:** office, owner
- **purpose:** At-a-glance business metrics.
- **visibility:** always.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web: the "Missed Calls" tile navigates `/phone`; the other tiles are static. Android: all KPI tiles are display-only (no tap).
- **request_body:** n/a
- **side_effects:** `navigate` (web, Missed Calls only) / none.
- **end_state:** web → Phone screen (Missed Calls).
- **failure_modes:** none.
- **parity:** MATCH on cards since 2026-12-23 (David: same six on both, 2nd Chance replaced by Completion Rate): Revenue (this month) / Jobs Today / Completed / In Progress / Missed Calls / Completion Rate, 3 per row (web phone drops to 2 per row only at very large text). Still DIVERGENT on taps: only web's Missed Calls opens Phone (reported to David, not changed).
- **status:** OK
- **status_note:** **2026-12-23: QA#85 FIXED (staging).** Both read `GET /reports/dashboard` `home`: Jobs Today = `home.jobs_today` (same rule and jobs as the Jobs tab Today chip, utils/job-activity.js, company day); Completed / Completion Rate = `home.completed_this_month` / `home.completion_rate_this_month_pct` (jobs made since the 1st, company day, share completed; equals Reports for This Month). In Progress = `home.in_progress_now` (2026-12-23, David: jobs being worked on right now, no date window, same jobs as the Jobs list In Progress filter). Missed Calls = `calls.missed`, still the last 30 days (unchanged). 2nd Chance stays reachable from the Home and Phone banners. Earlier: the tile labels and tap behavior differed. **2026-12-04 QA pass:** Still OPEN. **QA#85 (OPEN):** `GET /reports/dashboard` defaults to the last 30 days and counts jobs by `created_at` (reports.js:78-79,102), so Android "Jobs Today" (`jobs.total`, DashboardScreen.kt:211) and web "Scheduled Today" (`jobs.scheduled`, Dashboard.jsx:251,373) are 30-day counts, not today.

### `dashboard.second-chance`
- **label:** 2nd-Chance Leads banner
- **section:** widgets
- **actors:** office, owner
- **purpose:** Nudge to follow up unbooked/missed callers.
- **visibility:** when `second_chance > 0`.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/phone`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Phone screen.
- **failure_modes:** none.
- **parity:** BROKEN on Android (was wrongly marked MATCH). Both route to Phone when shown. (web uses `second_chance.total`; Android uses `second_chance.new_count`.)
- **status:** BROKEN (QA#78)
- **status_note:** **2026-12-04 QA pass:** **OUT OF DATE, corrected:** this row was marked MATCH. B sends `second_chance: {total, booked, recovery_rate_pct}` (reports.js:116-120). Web reads `.total` (Dashboard.jsx:253). Android reads `.new_count` (DashboardScreen.kt:197,217), which does not exist, so the Android tile is always 0 and the banner never shows. **QA#78 (OPEN).** Std: W.
### `dashboard.membership-row`
- **label:** Memberships-due-soon rows
- **section:** widgets
- **actors:** office, owner
- **purpose:** Jump to a customer whose membership service is due.
- **visibility:** when `dueSoon.length > 0` (shows up to 3).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/customers/:customer_id`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Customer Detail.
- **failure_modes:** none.
- **parity:** MATCH, both route a due-soon row to the customer.
- **status:** OK
- **status_note:** Data from `GET /memberships/due-soon`.

### `dashboard.membership-viewall`
- **label:** "View all" (memberships)
- **section:** widgets
- **actors:** office, owner
- **purpose:** Open the membership-plans management page.
- **visibility:** web only, when `dueSoon.length > 0`.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `navigate('/settings/membership-plans')` (Dashboard.jsx:401) — a real registered route. (P2.12: was `/memberships` → `*` fallback → `/dashboard`; fixed.)
- **request_body:** n/a
- **side_effects:** `navigate` → `/settings/membership-plans`.
- **end_state:** Membership-plans management page (no dedicated enrolled/due-soon list exists; lands on plan management).
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android has no "View all" (it shows "+N more" text, not a nav).
- **status:** OK (FIXED, P2.12 reconciled 2026-07-07)
- **status_note:** (History: the target used to be missing, `/memberships` bounced to `/dashboard`.) **2026-12-04 QA pass:** confirmed FIXED, Dashboard.jsx:402 navigates to `/settings/membership-plans`.

### `dashboard.active-jobs-list`
- **label:** Active Jobs list ("View all" + job cards)
- **section:** jobs
- **actors:** office, owner, tech
- **purpose:** Scan and open active jobs from the home screen.
- **visibility:** web: always (list section); empty-state when none. Android has no separate active-jobs list, jobs appear only as map pins.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** "View all" → `/jobs`; a job card → `/jobs/:id`. (list data from `GET /jobs?status=…&limit=50`)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Jobs list / Job Detail.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android relies on the full-screen map + the bottom-nav Jobs tab instead of an on-dashboard list.
- **status:** PARTIAL (QA#115)
- **status_note:** Web also renders an "Active Techs" strip from `GET /gps/live` (display-only). **2026-12-04 QA pass:** **QA#115 (OPEN, low):** the web Active Techs strip lists every row of `GET /gps/live` (Dashboard.jsx:256,431-450); that endpoint now returns all active technicians, incl. ones with no recent ping (gps.js:38-67), so offline techs show as active.

### `dashboard.job-map`
- **label:** Job/Tech Map + full-map icon
- **section:** map
- **actors:** office, owner
- **purpose:** See active jobs and live techs geographically.
- **visibility:** web: when Maps SDK ready and there are active jobs. Android: always (map fills remaining space).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** marker / InfoWindow "Open Job" → `/jobs/:id`; map icon on the map (top right, framed, spoken "Full map") → `/live-map` (Android `Route.LIVE_MAP`). Tech pins from `GET /gps/live`. 2026-12-23 (David: "put the icon on the map instead of the button, so we'll have no duplicates"): the "Full Map" text button and Android's top-bar map icon are gone; one icon on the map, same on both. Web: the map now sits right under the cards like Android (the "Job Map" heading row is gone; "N active jobs" shows top left on the map like Android). 2026-12-23 (David: same count on both, active jobs that have an address): both apps load `GET /jobs?status=scheduled,en_route,in_progress,unscheduled,follow_up&has_pin=true&limit=500`; the label is the server's `total`, every returned job is drawn at its stored pin, no lookups in the app (web used to draw only the first 20 and guess pins from part of an address in the browser; Android counted the pins it could place from the first 50). Pins are set only by the server from the job's address (utils/job-geocode.js): street plus ZIP or city + state, found on the street (not just the town) and in the job's state; otherwise no pin. Owner/admin `POST /jobs/pins/recheck` checks existing pins (dry run unless apply).
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job Detail / Live Map.
- **failure_modes:** none.
- **parity:** MATCH, both plot job + tech markers and link to Job Detail / Live Map. (web geocodes missing coords client-side; Android uses stored pins.)
- **status:** OK
- **status_note:** Web caps job markers at 20.

### `dashboard.paste-ticket`
- **label:** Paste Ticket (FAB)
- **section:** fab
- **actors:** office, owner
- **purpose:** Turn pasted ticket text into a pre-filled new job, the headline fast path.
- **visibility:** always (floating button).
- **precondition:** clipboard / pasted text non-empty.
- **confirm:** web opens a modal with an editable textarea + "Parse with AI"; Android reads the clipboard and parses immediately.
- **route_chain:** `POST /jobs/parse-ticket {text}` → navigate `/jobs/new` with `state.parsedData` (web) / `jobs/new?ticket=` (Android).
- **request_body:** `{ text }`
- **side_effects:** AI parse only (no DB write here); job is created later on the New Job screen.
- **end_state:** New Job form, pre-filled.
- **failure_modes:** none fatal, all-null parse shows an error and stays put.
- **parity:** PARTIAL, same endpoint; web review-modal vs Android instant clipboard parse (same divergence as the New Job screen).
- **status:** OK
- **status_note:** n/a
---

## SCREEN-LEVEL DRIFT FLAGS

- **Web "View all" memberships: FIXED (P2.12).** (History: `/memberships` was not a registered web route and bounced to `/dashboard`.) Now opens `/settings/membership-plans`.
- **KPI tiles diverge**, different metric sets per surface, and only web makes the Missed-Calls / 2nd-Chance tiles tappable (→ Phone).
- **Active Jobs list + Active Techs strip are web-only**, Android shows jobs only as map pins and techs as map markers (no on-dashboard list/strip).
- **Notifications bell is Android-only on this screen**, web's bell lives in the shared Layout shell, not the Dashboard component.
- **Refresh cadence differs**, web 60 s auto-refresh; Android `ON_RESUME` + a 30 s notification-count poll.
- **Clock toggle**, Android confirms with a dialog + elapsed time; web toggles directly.
- **UNVERIFIED:** the exact `MapViewModel`/`DashboardViewModel` request bodies (job/tech pin source); `second_chance` field name differs (`total` web vs `new_count` Android), both read from `GET /reports/dashboard`. **Resolved 2026-12-04:** B sends only `total`, so Android is wrong (QA#78).
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** partly fixed: QA#27 (still open: title gap and bell badge position still open (need an on-device look)).
- **QA pass 2026-12-04 (all OPEN):** QA#78 Android 2nd-Chance always 0; QA#85 "today" KPIs are 30-day counts; QA#115 web Active Techs includes offline techs; QA#27 Android layout/bell badge/"-$0.00".

- **QA part 1, 2026-12-05 (pushed to staging):** QA#27: bell badge on the icon; the blank band above every tab title removed (outer Scaffold insets consumed). VERIFIED on the emulator.

## 2026-12-11 batch (G3)
- **QA#115 FIXED (web):** Active Techs lists only techs with a recent ping (same rule as Android). VERIFIED: no tech online, strip empty.

- **QA#78 FIXED (Android):** 2nd Chance tile reads second_chance.total (server field, same as web); was new_count (never sent), always 0.

## 2026-12-14 voice to job
- **New action `dashboard.speak-job` (Speak Job):** a mic button next to Paste Ticket (web: beside the Paste Ticket FAB, only when the browser has speech recognition; Android: "Speak Job" just above Paste Ticket on the map, only when the phone has a recognizer). Opens "Speak the Job": listening starts at once (browser speech keeps going through pauses until the mic is tapped; Android uses the phone's recognizer, tap the mic to add more), the words land in an editable box, and Fill Job sends them through the SAME `POST /jobs/parse-ticket` and New Job form as Paste Ticket (same customer match). Free: device/browser speech + the existing Paste Ticket call. VERIFIED on staging: web (Playwright, words typed into the box) and Android emulator (no mic audio there; words typed into the box). (David's 106, 2026-12-15: no Google speech screen any more; our small "Listening, tap to stop" bar, see sms-thread.md `common.mic-listening-bar`.)

## 2026-12-14 customer match
- Paste Ticket / Speak Job from the Dashboard hand the parse to New Job; any customer match there now opens "Returning Customer Found" on web too (same as Android). See new-job.md 2026-12-14.

## 2026-12-15 refund rule (David: refunds count on the day they happen)
- Revenue tiles (`GET /reports/dashboard` revenue block: total, today, this month, last month) count a refund on its refund day (`utils/money-ledger.js`), not by rewriting the day the money came in. Backend ba1862b. Example on staging: 12/15 shows $40 = a $200 payment minus $160 of refunds dated 12/15.

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- `GET /reports/dashboard` no longer needs Reports. With "Company numbers on Home" (reports view + company_stats) it is the company; without it every tile is his own (jobs assigned to him, money from invoices on his jobs only with payments Own+, his calls, 2nd Chance 0) and the reply says `scope: "own"`, `top_techs: []`.
- Subtitle reads "Your numbers and your jobs." when scope is own. Paste Ticket / Speak Job FABs only with "Can create new jobs".
- Job Map shows the active jobs he can see (his own; all with "See all jobs"). Active Techs strip uses `GET /gps/live`, which returns only himself without "See all jobs".
- **Phone web bottom nav (David's 10, Fold7 DuckDuckGo):** labels looked cut off. Likely cause (not reproduced: test browsers report no gesture-bar inset): the bar was a fixed 56px with the inset as padding inside it. Changed so the bar is 56px plus the inset, labels never wrap, and page content pads by the same amount (web only). Checked at 412px and 344px widths; NEEDS David's Fold7 check in DuckDuckGo and Chrome (DuckDuckGo's own bottom toolbar is another possible cause).
- Android Home (915bb4f): the numbers report is always asked for (own scope for a tech); a refused or failed report no longer replaces the whole Home, so the map, New Job / Paste Ticket / Speak Job and Active Jobs always draw. This was why David's tech saw no map.
- Web Home Job Map is now always shown, centered like Android when there are no pins (was hidden when he had no active jobs).

## 2026-12-23 David: street-level pins and the address-fix line (staging)
- Under the Home map (both apps): **"N jobs need an address fix"** (`address-fix-line`; "1 job needs an address fix"; hidden at 0). It counts active jobs (scheduled, en route, in progress, unscheduled) with no pin, from `GET /jobs?status=...&has_pin=false` (same visibility as the map count). A tap opens "Jobs that need an address fix": job number, customer, address, and the reason ("Address is missing a part (street, city or ZIP)" or "Address not found", from `address_issue`). Tapping a job opens it. Web: Modal (`address-fix-list`); Android: AlertDialog.
- When the exact house is not found, the server puts the pin on the job's own street in the job's own city or ZIP (`jobs.pin_approx`). Such a job is on the map and in the map count, not in the line. Never a look-alike street or another town: no street match there = no pin.
- A street-level pin says **"Approximate: on the street, not the house"** in the web pin popup (`pin-approx`, amber ring); Android adds "Approximate" to the marker text. Directions still use the written address.
- Staging demo company after the recheck: map 13 active jobs, 54 jobs need an address fix (mostly fake test addresses). Web and Android the same.

## 2026-12-24: Follow-up jobs on the home screen (David), staging only
- Jobs in status Follow-up are open jobs: on the home map (purple pin), in the active list, and in Jobs Today on their follow-up day (or the day they moved to Follow-up; since 2026-12-25). They are not in Completed or Revenue.
