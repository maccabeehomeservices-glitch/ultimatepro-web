# Screen Map, Calendar

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `calendar` |
| `display_name` | Calendar |
| `surfaces` | android, web |
| `route_android` | `calendar` → `CalendarScreen` (CalendarScreen.kt, 57 lines) |
| `route_web` | `/calendar` → `Calendar` (Calendar.jsx, 171 lines) |
| `primary_actors` | office, owner, tech |
| `purpose` | See scheduled jobs on a calendar and jump into them. Web is a full-month grid with a per-day modal (open / edit / create); Android is a one-week strip + a single-day agenda list. Both are read-only views over the jobs data, there is no calendar/event store; the "calendar" is just `GET /jobs` filtered by date. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#38 (not tested: needs deploy). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Added QA#38 (BROKEN), QA#115, QA#119 (all OPEN). Prior: 2026-05-31 · Stage-1 read-only audit · commit: 9366abe |

### load_sequence
**Web** (Calendar.jsx 29–31): `GET /jobs?from={monthStart}&to={monthEnd}&limit=200`, the whole visible month. **Android** (CalendarScreen.kt 17): `vm.load(from=selected, to=selected)` → `GET /jobs?from={day}&to={day}`, only the **selected day**. Both key off `scheduled_start` (web also falls back to `scheduled_date`/`date`/`start_date`).

### entry_points
- Both: from the More/Settings menu (web Settings → Calendar; Android Settings → Calendar) and direct route. Android also reached via Dashboard/JobDetail "onJob"-style nav is not calendar, calendar is its own route.

---

## ACTIONS

---

### `calendar.range-nav`
- **label:** Month prev/next + swipe (web) · Week strip + "Today" (Android)
- **section:** header
- **actors:** office, owner, tech
- **purpose:** Move the visible date range.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** changes the date range → re-issues `GET /jobs?from&to` (web `limit=200`, whole month; Android single day)
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Jobs for the new range loaded.
- **failure_modes:** none.
- **parity:** DIVERGENT, web is a **month grid** with prev/next chevrons + horizontal swipe, loading the whole month (`limit=200`); Android is a **one-week strip** with a "Today" button, loading only the selected day (`from=to=day`).
- **status:** OK (QA#38 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#38)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#38 fixed in code 2026-12-04 (not yet deployed): B jobs from/to use company-day bounds; not tested: needs deploy. No month/week/day view toggle exists on either surface, the view model is fixed per platform. **2026-12-04 QA pass:** **QA#38 (OPEN, verified):** `GET /jobs` filters `j.scheduled_start <= to` (jobs.js:209-210) and both apps send a bare date as `to` (= midnight). Android sends `from=to=day` (CalendarScreen.kt:18), so it only gets jobs at exactly 00:00 and most days are empty. Web sends `endOfMonth` as a bare date (Calendar.jsx:31-33), dropping jobs after 00:00 on the last day. Both need an end-of-day bound.

### `calendar.day-select`
- **label:** Tap a day
- **section:** grid / week-strip
- **actors:** office, owner, tech
- **purpose:** Focus a single day's jobs.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** web: opens a day modal (local, no fetch, month data already loaded). Android: sets `selected` → re-fetches that day's jobs.
- **request_body:** n/a
- **side_effects:** web local state; Android `read-refresh`.
- **end_state:** web → day modal with that day's jobs; Android → day agenda list updates.
- **failure_modes:** none.
- **parity:** DIVERGENT, web shows a per-day **modal** (data already in memory from the month load); Android re-queries the day and renders an inline agenda.
- **status:** OK (QA#38 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#38)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#38 fixed in code 2026-12-04 (not yet deployed): B jobs from/to use company-day bounds; not tested: needs deploy. Day status dots (web, up to 3) are colored by `statusColor(job.status)`. **2026-12-04 QA pass:** **QA#38 (OPEN):** the Android day re-query (`from=to=day`) matches midnight only, so the agenda is usually empty.

### `calendar.job-open`
- **label:** Job row/card
- **section:** day list
- **actors:** office, owner, tech
- **purpose:** Open a scheduled job.
- **visibility:** when the focused day has jobs.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/jobs/:id`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job Detail.
- **failure_modes:** none.
- **parity:** MATCH, both route a calendar job to Job Detail.
- **status:** PARTIAL (QA#115)
- **status_note:** **2026-12-04 QA pass:** **QA#115 (OPEN, low):** web day modal shows `job.customer_name || job.customer?.name` (Calendar.jsx:144); `GET /jobs` sends `cust_first`/`cust_last`, so the name is blank.
### `calendar.job-edit`
- **label:** "Edit" (per job, in the day modal)
- **section:** day modal
- **actors:** office, owner
- **purpose:** Jump straight to editing a scheduled job.
- **visibility:** web day modal only. Android has no edit shortcut on the calendar.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** navigate `/jobs/:id/edit`
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job edit form.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android's day card only opens Job Detail (no inline edit).
- **status:** OK
- **status_note:** n/a
### `calendar.new-job-on-day`
- **label:** "+ New Job on This Day"
- **section:** day modal
- **actors:** office, owner
- **purpose:** Create a new job pre-scheduled to the tapped day.
- **visibility:** web day modal only. Android has no create-from-calendar.
- **precondition:** A day is selected.
- **confirm:** n/a
- **route_chain:** navigate `/jobs/new?date={yyyy-MM-dd}` (the New Job form reads the `?date=` query param to prefill `scheduled_date`)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** New Job form, date prefilled.
- **failure_modes:** none.
- **parity:** WEB-ONLY, Android has no create button on the calendar (create happens from Jobs/Dashboard).
- **status:** OK
- **status_note:** Confirmed against the New Job audit: JobForm prefills from `?date=`.

### `calendar.qa119-week-start`
- **label:** First day of the week
- **section:** header
- **actors:** office, owner, tech
- **purpose:** Lay out the week the same way on both apps.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (UI only)
- **request_body:** n/a
- **side_effects:** none
- **end_state:** Web week starts Sunday; Android Monday.
- **failure_modes:** none
- **parity:** PARTIAL, web `startOfWeek` default + `DAY_NAMES` Sun..Sat (Calendar.jsx:11,14); Android week strip from Monday (CalendarScreen.kt:22).
- **status:** PARTIAL
- **status_note:** **QA#119 (OPEN, low, seen on screen).** Added 2026-12-04.

---

## SCREEN-LEVEL DRIFT FLAGS

- **Different view models**, web = month grid (loads the whole month, `limit=200`); Android = one-week strip + single-day agenda (loads `from=to=day`). No view-toggle on either.
- **Edit + Create-on-day are web-only**, Android's calendar is open-only (tap a job → Job Detail); it has no inline Edit and no create-from-calendar.
- **No calendar/event store**, the "calendar" is purely `GET /jobs` filtered by date; there is no schedules/events endpoint behind this screen (the `schedules` table exists but is not what this screen reads).
- **UNVERIFIED:** none material, both surfaces' behavior is fully visible in the components read.
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#38 (not tested: needs deploy).
- **QA pass 2026-12-04 (all OPEN):** QA#38 bare `to=` date (Android days mostly empty, web drops last-day jobs); QA#115 blank customer names in the web day list; QA#119 week start differs.

- **P2.19 — arrival window (2026-07-07).** Each calendar day-agenda job entry now shows its scheduled time, rendering the window ("8:00 AM – 10:00 AM") when `scheduled_end` is present and distinct from `scheduled_start` (Calendar.jsx). Calendar grouping/filtering remains by `scheduled_start` day (unchanged).

## 2026-12-11 batch
- **Monday week start (QA#119, David's 71): every calendar and date picker starts the week on Monday on both apps. Web: new components/ui/DateField.jsx replaces every native date input (Jobs custom range, New Job date, Invoice due date, Payments, Reports, Network, Payroll via Input type=date) and Calendar.jsx month grid uses weekStartsOn 1. Android: every DatePicker uses ui/common/MondayDatePicker.kt (rememberMondayDatePickerState + MondayDatePicker, which shows the picker under a Monday-first locale). This Week / Last Week math was already Monday-Sunday on both apps; the backend has no week math. VERIFIED: web picker header Mon..Sun, calendar Mon..Sun; Android picker Monday..Sunday and a picked date saves.**

- **QA#115 FIXED (web):** day list shows the customer name (cust_first/cust_last). VERIFIED (July 15: Customer3 Demo).
- **Android calendar grid VERIFIED Monday-first on the emulator (M T W T F S S).**

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Calendar reads `GET /jobs` (server-scoped): own-only people see only their jobs; "See all jobs" shows every job read only. `GET /schedules` is his own unless he sees all jobs.
- "+ New Job on This Day" only with "Can create new jobs".
