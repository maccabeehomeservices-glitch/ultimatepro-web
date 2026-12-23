# Screen Map, New Job (Job Form)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `new-job` |
| `display_name` | New Job (Job Form) |
| `surfaces` | android, web |
| `route_android` | `jobs/new?ticket={ticket}` **and `jobs/:id/edit`** → `JobFormScreen` (JobScreens.kt; edit passes `editJobId` and reuses this redesigned form — unified create+edit like web, P2.1 2026-07-06. The pre-redesign `JobEditScreen` + its `AddLineItemDialog`/`LineItemInput` helpers were REMOVED as dead code, P2.15 2026-07-07) |
| `route_web` | `/jobs/new` (and `/jobs/:id/edit`) → `JobForm` (JobForm.jsx, 1015 lines) |
| `primary_actors` | office, owner |
| `purpose` | The front door of the whole system. Office/owner turn an incoming call, online booking, or pasted ticket into a job: pick or create the customer, set source/type/assignment/schedule, then Save (or Save & Send to notify the assignee). The Paste Ticket AI feature is the headline, it parses raw notes into a pre-filled form and looks up the customer. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#39 (not tested: needs a save on staging). Prior: 2026-12-04 · re-verified vs staging code (QA pass). Added QA#39, QA#67, QA#68, QA#100, QA#101 (all OPEN). Corrected the stale notify-tech note (backend now supports 'both' and honors tech_id, P2.36). Android deep-link ticket arg confirmed read by the VM (JobScreens.kt:168). Prior: 2026-07-07 · P2.16: (F1) backend PUT /jobs/:id can now switch source to My Company (explicit-null clears job_source_id/ad_channel_id, mirrors the assignment pattern); (F2) Android edit-form Job Source dropdown prefills the real source name (job_source_name→ad_channel_name→My Company) instead of always "My Company". Prior: P2.1l Part B: paste-ticket `match_type` gates auto-attach (phone→auto, name→surface choice default Create New) on both platforms. Prior: 2026-07-06 · P2.1: Android edit unified into `JobFormScreen` (`editJobId` → prefill + `PUT /jobs/:id`; create-only Paste/SEND-VIA/Save&Send hidden, customer read-only). Locked by Maestro `regression_job_form_create/edit`. Prior: 2026-06-01 · Dead-code removal: edit-mode Status `<select>` + `form.status` seeds deleted from JobForm.jsx (never sent on save). Prior: Phase 1 F2/F2b/F3; TZ feature COMPLETE (1/3 backend, 2/3 web, 3/3 Android) + display follow-up: Jobs LIST rows on both platforms + both Joby job_assigned auto-messages now render job-zone time. |

### load_sequence
Form loads local state; pulls dropdown data: users (team), roster techs, job sources, ad channels, network connections. In edit mode (`/jobs/:id/edit`) it first loads the job via `GET /jobs/:id`.

### entry_points
- **Android:** Jobs list "+", Dashboard (incl. `jobs/new?ticket={text}` deep link; the VM reads it via SavedStateHandle and parses it, JobScreens.kt:168, confirmed 2026-12-04).
- **Web:** Jobs list "+ New Job" → `/jobs/new`; Job Detail edit pencil → `/jobs/:id/edit`.

---

## ACTIONS

The form's **fields** are inventoried at the bottom (they don't each call a route). The **actions** below are the things that actually do something, Paste Ticket, Save, Save & Send, Cancel, and the customer-resolution flows.

---

### `new-job.paste-ticket`
- **label:** Paste Ticket
- **section:** top-bar
- **actors:** office, owner
- **purpose:** Turn raw pasted notes (call notes, lead email, text) into a pre-filled job in one tap, the platform's signature time-saver.
- **visibility:** always (top of form)
- **precondition:** Clipboard / pasted text is non-empty.
- **confirm:** n/a
- **route_chain:** `POST /jobs/parse-ticket {text}` → Anthropic `claude-sonnet-5-5` (low effort, utils/parse-ticket.js; told today's date; QA#130/131) parses → returns `customer_name, company_name, email, address, city, state, zip, job_title, job_description, scheduled_date, scheduled_time, source, source_review_link, leftover_notes, ticket_ref, phone_numbers[], phone, existing_customer_id, existing_customer, existing_jobs[]`
- **request_body:** `{text}`
- **side_effects:** `update-record` (form prefill, local), customer lookup (see customer-resolution)
- **end_state:** Form fields pre-filled; customer matched or staged for creation.
- **failure_modes:** none fatal, web maps `p.type||p.job_type` for the type chip but parse returns neither → type stays default (dead mapping, harmless).
- **parity:** PARTIAL, Web opens a modal with an editable textarea + "Parse with AI" button. Android reads the clipboard and parses **immediately**, no modal.
- **status:** PARTIAL
- **status_note:** Web = review-before-parse modal; Android = instant parse. Both call the same endpoint. 2026-12-04: still OPEN (by design). Android deep-link ticket arg IS consumed (JobScreens.kt:168).

### `new-job.customer-resolution`
- **label:** Customer match / create (auto, during parse or at save)
- **section:** customer-card
- **actors:** office, owner
- **purpose:** Attach the right customer, link an existing one (returning customer) or create a new record, without manual searching.
- **visibility:** runs on parse (both) and at save when no customer is linked yet.
- **precondition:** A parsed/typed name or phone exists.
- **confirm:** **SUPERSEDED 2026-12-14 (David: "match it to the Android"):** on BOTH apps ANY parse match (phone or name, pasted or spoken) opens "Returning Customer Found" (5 options, each saves at once; see the 2026-12-14 section). Old text: Duplicate choice UI on a NAME-only match (never on a phone match). **P2.1l Part B:** `POST /jobs/parse-ticket` returns `match_type` = `phone` | `name` | `null`. `phone` → auto-attach silently (unchanged). `name` (even name+address, no phone) → NEVER silently attach → surface the duplicate-choice UI (web 3-option modal / Android sheet) with the candidate shown, **defaulting to Create New** (web: Create New is the primary button AND the dismiss action; Android: `customerId` is left null so dismissing the sheet creates a new customer from the parsed name/phone). `null` → create new.
- **route_chain:** `GET /customers?search=` (lookup) → `POST /customers` (create) ; Android save-time also calls `vm.checkDuplicateByPhone` (endpoint UNVERIFIED)
- **request_body:** create: `{first_name, last_name, phone, email, type:'residential'}` — web's Create-New-from-duplicate uses the **parsed** ticket phone (not the matched customer's).
- **side_effects:** `create-record` (customer), sets `linked_job_id` on Go-Back/Follow-Up (Android)
- **end_state:** Job linked to the right customer — auto-attached on a phone match, or explicitly chosen (default Create New) on a name match.
- **parity:** **MATCH since 2026-12-14** (web now has the same 5-option Returning Customer Found flow, see below). Old text: Both platforms now gate auto-attach on the backend `match_type` (no client-side re-derivation). Web shows a 3-option modal (Create New [default] / Use This Customer) for name matches; Android shows its 5-option sheet (Returning / Go-Back-Warranty / Follow-Up / **Create New Customer** / Cancel) with `customerId` pre-set only on a phone match. **P2.21:** the Android sheet now has an explicit "Create New Customer" button (green) that creates a brand-new customer from the PARSED name/phone (not the matched duplicate) via `doSaveNow(forceNewCustomer=true)` and saves the job immediately — mirroring web's primary Create-New action; swipe-dismiss still keeps the parsed fields (customerId null → Save creates new), while "Cancel — Clear All Fields" wipes them. JUDGMENT: the sheet still auto-opens for phone matches too (preserving Go-Back/Follow-Up for repeat customers) — the difference is only whether `customerId` is pre-attached.
- **status:** PARTIAL (2026-12-04, QA#68; was OK after P2.1l)
- **status_note:** **QA#68 (OPEN):** web creates the customer during the parse itself (`resolveCustomer` → `POST /customers`, JobForm.jsx:409,424), so an abandoned form leaves an orphan customer; web "Create New" from the duplicate modal sends only first/last/phone and drops phone2/email/address (JobForm.jsx:486-491). Std: A (creates at save with phone2/email/address, JobScreens.kt:3458-3468). Prior (still true): name-only matches no longer silently attach on either platform. Client paste→duplicate flow verified by backend match_type contract test + code review (full UI E2E blocked by clipboard-on-headless + live-AI, per P2.1d).

### `new-job.save`
- **label:** Save Job / Save Changes
- **section:** footer (web) + top-bar (Android also has a top Save)
- **actors:** office, owner
- **purpose:** Create the job (or save edits). The core action.
- **visibility:** always
- **precondition:** Web: a customer must be resolved. Android: none (auto-creates customer).
- **confirm:** n/a
- **route_chain:** create `POST /jobs` ; edit `PUT /jobs/:id`
- **request_body:** **Web** `{customer_id, type, notes, description(=notes), address, city, state, zip, scheduled_start, assigned_to, assigned_roster_tech_id, source_type, job_source_id, ad_channel_id}` (+ `notify_*` only on Save & Send). **Android** `{type, address, city, state, zip, notes, scheduled_start, assigned_to, assigned_roster_tech_id, source(label), source_type, job_source_id, ad_channel_id, customer_id, linked_job_id, notify_sms/email/push(always), skip_duplicate_check:true}`.
- **side_effects:** `create-record` (job), `commission-resolve` (status set by assignment), optional auto-dispatch, `joby-trigger` (`job_assigned` if assigned), `push` to company, in-app notification, socket `job:created`, background geocode
- **end_state:** Job created at status `scheduled` (if assigned) or `unscheduled` (if not); navigate to the new job (web) / pop back (Android).
- **failure_modes:** `field-mismatch`/schema-noise, `notify_sms/email/push` are sent but are NOT jobs columns; `POST /jobs` never reads them → silently ignored (notification is driven separately by dispatch/notify-tech).
- **parity:** PARTIAL. 2026-12-14: web now sends `linked_job_id` (Go-Back / Follow-Up link). Old text: Web sends `description` + omits `source` label / `linked_job_id` / `skip_duplicate_check`. Android sends `source` label + `linked_job_id` + `skip_duplicate_check`, omits `description`, sends `notify_*` always.
- **status:** PARTIAL
- **status_note:** Functional both sides; payload differs (OPEN, re-checked 2026-12-04, JobForm.jsx:559-582). **QA#101 (OPEN):** `POST /jobs` never reads `notify_*` (jobs.js:371-380 destructure); web edit sends `description = notes` (JobForm.jsx:563), so each edit overwrites the job description with the notes text.

### `new-job.scheduled-start`
- **label:** Date + Time → scheduled_start
- **section:** schedule
- **actors:** office, owner
- **purpose:** Set when the job is scheduled.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** part of `POST /jobs` payload
- **request_body:** `scheduled_start` (ISO string or null)
- **side_effects:** `update-record`
- **end_state:** Job carries the chosen start time (or none).
- **failure_modes:** none, both surfaces now send `{ scheduled_local (naive wall-clock), lat, lng }`; the backend (Path B) resolves the address zone and converts to a UTC instant, and both surfaces display in `effective_timezone`. 2pm stays 2pm end-to-end and cross-platform.
- **parity:** MATCH, web (TZ 2/3) and Android (TZ 3/3) write the same `{ scheduled_local, lat, lng }` contract and render the stored UTC instant in the job's zone with a zone label. Blank date → `null` on both (F2).
- **status:** OK
- **status_note:** Timezone resolved on both platforms (TZ 1/3+2/3+3/3). Each job carries its address timezone (`jobs.job_timezone`, resolved from lat/lng via `tz-lookup`); the backend is the single converter (luxon: `scheduled_local` + zone → UTC `TIMESTAMPTZ`); responses expose `effective_timezone`. Web uses date-fns-tz, Android uses java.time (native on minSdk 26). **Display-fix correction (device-testing follow-up):** the 2/3 + 3/3 notes claimed "both surfaces display in effective_timezone" but the **Jobs LIST rows were a missed surface**, web `Jobs.jsx`/`humanizeScheduled` rendered browser-local and Android `JobListScreen`/`humanizeScheduled` mis-parsed the `.000Z` to device-local. Now fixed: **all four read surfaces, list, calendar, detail, edit-prefill, render in the job zone with a zone label** on both platforms. Additionally **both date-only Joby `job_assigned` auto-messages**, the tech "New Job Alert" and the customer "Booking Confirmation" (SMS + email), now include the time (`{{job_time}}`) in the job's zone (were date-only); seed updated + the one-time `scripts/backfill-joby-jobtime.js` migrated existing companies' templates (14 rows: 7 tech + 7 customer). The third `job_assigned` customer message, the **"24h Reminder"**, already carried `{{job_time}}` (no `{{job_date}}`) and likewise renders in the job's zone via the same shared `buildVars` change, no migration needed. So **all three** `job_assigned` messages now show job-zone time. Backfill `scripts/backfill-job-timezones.js` (already run in prod: 63 jobs → America/New_York) populates pre-existing jobs.

### `new-job.assign`
- **label:** Assign (self / team / roster / partner)
- **section:** assignment
- **actors:** office, owner
- **purpose:** Choose who does the job.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** part of `POST /jobs` (`assigned_to` for self/team user, `assigned_roster_tech_id` for roster). Partner → neither field sent.
- **request_body:** `assigned_to` XOR `assigned_roster_tech_id`
- **side_effects:** `update-record`; backend sets status `scheduled` if assigned else `unscheduled`
- **end_state:** Job assigned to a user or roster tech; partner requires a later "Send To" from Job Detail.
- **failure_modes:** none, partner intentionally deferred to Job Detail.
- **parity:** PARTIAL, Web = inline tabs + dropdown; Android = button → AlertDialog. Web renders a Partner dropdown but (like Android) sends no partner field; both instruct partner-forwarding via Job Detail.
- **status:** OK
- **status_note:** "Self" = the owner user id (status still becomes `scheduled`).

### `new-job.send-via`
- **label:** Send Via, SMS / Email / Push (Save & Send)
- **section:** assignment / footer
- **actors:** office, owner
- **purpose:** Notify the assignee when saving.
- **visibility:** only when assignment is not "self" (Push only for team)
- **precondition:** Job is being assigned to someone other than self.
- **confirm:** n/a
- **route_chain:** Both: `POST /roster-techs/notify-tech` (Phase 1 F3, web now mirrors Android; the endpoint serves both roster techs and app-user techs).
- **request_body:** `{job_id, tech_id, method}`, `method` is `'sms'` or `'email'` (`tech_id` ignored; backend derives the tech from the job).
- **side_effects:** `sms-tech`/`email-tech` (the assigned technician is notified). The customer en-route SMS is no longer fired here; it lives at Job Detail's dispatch/arrived actions.
- **end_state:** Assigned tech notified about the new job.
- **failure_modes:** **CORRECTED 2026-12-04:** backend `notify-tech` now accepts `'sms' | 'email' | 'both'` and honors `tech_id`/`tech_type` (roster-techs.js:76,128-131, P2.36). The old "no 'both' branch" note was out of date. **QA#100 (OPEN):** web still sends one method and prefers SMS (JobForm.jsx:592), so SMS+Email sends SMS only; Android sends `'both'`. **QA#67 (OPEN):** Android notifies only for a ROSTER tech (never a team member), never in edit mode, and not on the save that runs after the duplicate phone check (`doSaveNow()` without `sendToTech`, JobScreens.kt:3475,3512). A push-only selection sends nothing on either.
- **parity:** PARTIAL, both use `/roster-techs/notify-tech` (tech, not customer), but Android often skips it (QA#67, Std: W) and web cannot send both channels (QA#100, Std: A).
- **status:** BROKEN (2026-12-04, QA#67 + QA#100)
- **status_note:** Phase 1 F3 (2026-06-01): web Save & Send now notifies the TECH (mirroring Android), not the customer. The customer "on the way" dispatch SMS stays available at Job Detail (dispatch/arrived), where it belongs. The web `rosterTechsApi.notifyTech` body key was corrected (`notify_method` → `method`).

### `new-job.qa39-arrival-end`
- **label:** Arrival window end time (web)
- **section:** schedule
- **actors:** office, owner
- **purpose:** Save the optional "to" time of the arrival window (P2.19).
- **visibility:** schedule row, enabled once a start time is set
- **precondition:** date + start + end set
- **confirm:** n/a
- **route_chain:** part of `POST /jobs` / `PUT /jobs/:id`
- **request_body:** `scheduled_end_local` (should be)
- **side_effects:** `update-record` (`scheduled_end`)
- **end_state:** Web: window end is lost. Android: saved.
- **failure_modes:** `field-drop`: web builds `scheduled_end_local` (JobForm.jsx:535,569) but `jobsApi.create`/`update` (api.js:166-225) forward only `scheduled_end`, never `scheduled_end_local`, so jobs.js:432,811 never receive it.
- **parity:** PARTIAL, Android sends it on create and edit (JobScreens.kt:3409,3442). Std: A.
- **status:** OK (QA#39 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#39 fixed in code 2026-12-04 (not yet deployed): web api.js forwards scheduled_end_local; not tested: needs a save on staging. QA#39 (OPEN, verified 2026-12-04).

### `new-job.cancel`
- **label:** Cancel / Back
- **section:** top-bar / footer
- **actors:** office, owner
- **purpose:** Leave without saving.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Returns to previous screen.
- **failure_modes:** none
- **parity:** PARTIAL, Web has both a top Back and a footer Cancel; Android has top-bar back only (and an extra top-bar Save).
- **status:** OK
- **status_note:** n/a
### `new-job.status-field`
- **label:** Status dropdown (edit mode)
- **section:** schedule (web edit only)
- **actors:** office, owner
- **purpose:** (Former) set job status while editing. The control was dead (never sent on save).
- **visibility:** REMOVED from the web form (2026-06-01). Android never had it on the form (status changes via Job Detail `POST /jobs/:id/status`; the edit flow now uses the unified `JobFormScreen`, P2.1).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** n/a, the field never reached the API (`buildPayload` omitted it; `PUT /jobs/:id` never read it).
- **request_body:** n/a (removed)
- **side_effects:** none
- **end_state:** n/a.
- **failure_modes:** none, the dead `<select>` + both `form.status` seeds were deleted (JobForm.jsx).
- **parity:** n/a (gone from web; Android never had it).
- **status:** REMOVED
- **status_note:** 2026-06-01 dead-code removal: the edit-mode Status `<select>` and the `form.status` seeds were deleted from JobForm.jsx. Status changes only via `POST /jobs/:id/status` from Job Detail.

---

## FIELD INVENTORY (form inputs, reference, not actions)

| # | Field | Web | Android | Maps to | Notes |
|---|---|---|---|---|---|
| 1 | Job Source | select (My Company / Contacts / Ad Channels) | dropdown | `source_type` + `job_source_id`/`ad_channel_id` | default own_company |
| 2 | Job Type | chip group (9 labels) | chips (6 raw enums) | `type` | web maps synthetic labels; web has no "emergency" chip, Android does |
| 3 | Assign | tabs self/team/roster/partner | button→dialog | `assigned_to`/`assigned_roster_tech_id` | see `new-job.assign` |
| 3d | Send Via | checkboxes SMS/Email/Push | AppSwitch | `notify_*` (NOT job columns) | shown only when not-self |
| 4 | Customer | search + dropdown / pill | name text (✓ when matched) | `customer_id` | web required; Android auto-creates |
| 4a/b | Extra phones / emails | repeatable text | repeatable text | customer record (post-save) | persistence path UNVERIFIED |
| 5 | Street Address | text + Google Places | PlacesAddressField | `address` | P2.18: see note. 2026-12-23: the pin is set by the server from the saved address; typing in any address field clears the picked coordinates (both apps), and the server ignores coordinates sent by the app |
| 5a | City / State / ZIP | text | text | `city`/`state`(→abbr)/`zip` | |
| 5b | Address-inaccurate warning | banner (edit + `address_verified===false`) | n/a | n/a | web-only |
| 6 | Job Notes | textarea | text (3 lines) | `notes` (web also `description`) | |
| 7 | Date | native date input | field → DatePicker dialog | part of `scheduled_start` | see `new-job.scheduled-start` |
| 7a | Time | native time input | field → TimePicker dialog | part of `scheduled_start` | |
| 8 | Status | select (edit only) |, (JobEditScreen) | not sent | DEAD on save (web) |

---

## SCREEN-LEVEL DRIFT FLAGS

- **scheduled_start timezone: RESOLVED both platforms (TZ 1/3+2/3+3/3 + device-testing follow-up).** Each job carries its address timezone; the backend (Path B) is the single converter (`scheduled_local` + coords → resolve zone → UTC `TIMESTAMPTZ` + store `job_timezone`); both web (date-fns-tz) and Android (java.time, minSdk 26) display the stored instant in `effective_timezone` with a zone label across **all four read surfaces, list, calendar, detail, edit** (the LIST rows were a missed surface in 2/3/3/3 and are now fixed). Both **Joby `job_assigned` messages** (tech "New Job Alert" + customer "Booking Confirmation", SMS + email) now include job-zone time (`{{job_time}}`), seed + migration (14 rows). 2pm stays 2pm end-to-end and cross-platform. Blank→null (F2) + status-flip (F2b) intact. Backfills: `scripts/backfill-job-timezones.js` (run: 63 jobs) and `scripts/backfill-joby-jobtime.js` (template migration).
- **Status auto-flip on edit (Phase 1 F2b):** `PUT /jobs/:id` now promotes `unscheduled → scheduled` when a date is added on edit (previously it left a stale `unscheduled` badge on a dated job). The reverse (clearing a date) is not reachable through PUT, it COALESCEs `scheduled_start`, so a null payload means "keep", deferred follow-up.
- **Customer-required asymmetry:** web blocks without a customer; Android auto-creates one.
- **"Save & Send" RESOLVED (Phase 1 F3):** both surfaces now notify the assigned tech via `/roster-techs/notify-tech`; the premature customer dispatch at creation was removed.
- **Web Status field RESOLVED (2026-06-01):** the dead edit-mode Status `<select>` + `form.status` seeds were removed from JobForm.jsx. Status is set only from Job Detail.
- **notify_sms/email/push** sent by both but ignored by `POST /jobs` (not columns).
- **Android-only carried fields:** `source` label + ticket #, `linked_job_id`, `skip_duplicate_check`, richer duplicate sheet.
- **Web notify email-only path** is a no-op; unused `calls` array. (2026-12-04: email-only now sends email; the SMS+Email case still sends SMS only, QA#100.)
- **UNVERIFIED (needs Stage-2 read of JobViewModel/CrmRepository):** Android `vm.parseTicket` body, `vm.checkDuplicateByPhone` endpoint, extra-phones/emails persistence path. (Deep-link `ticket` arg: RESOLVED 2026-12-04, read at JobScreens.kt:168.)

- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#39 (not tested: needs a save on staging).
- **QA pass 2026-12-04 (all OPEN):** QA#39 web drops the arrival-window end (`new-job.qa39-arrival-end`); QA#67 Android Save & Send often skips the tech notify and QA#100 web SMS+Email sends SMS only (`new-job.send-via`); QA#68 web creates the customer at parse time and Create New drops phone2/email/address (`new-job.customer-resolution`); QA#101 `notify_*` ignored by `POST /jobs` and web edit overwrites description (`new-job.save`).

- **P2.18 — address autocomplete keyboard fix (2026-07-07, Android).** The Android `PlacesAddressField` (JobScreens.kt, both New-Job usages) surfaced Google Places suggestions in a Material `DropdownMenu` — a focusable popup that stole focus and dismissed the keyboard on every keystroke, and it called Places per letter. Fixed: suggestions now render in a **`Popup(focusable=false)` anchored under the field** (keyboard stays up), and the Places request is **debounced ~300ms** (one call after typing settles, not per letter), with a `suppressQuery` guard so selecting/clearing doesn't reopen the dropdown. WEB: no bug — JobForm + CustomerForm use the **native `google.maps.places.Autocomplete` widget** (`.pac-container` dropdown does not blur the input), verified by code. Automated char-by-char Maestro/Playwright assertion deferred (Places-network + IME-state not deterministically assertable without a live Maps key + network) → on-device / nightly, per the device-test pattern.

- **P2.19 — arrival windows (2026-07-07, both platforms).** Optional "Arrival window end" time next to the scheduled time (web `JobForm.jsx` `scheduled_end_time`; Android `JobFormScreen` `schedEndTime` + its own TimePicker, enabled once a start time is set). On save, both send `scheduled_end_local` (a wall-clock, only when date+start+end all set); the backend tz-converts it with the SAME zone as start (`routes/jobs.js`). `scheduled_start` stays the canonical sort/filter key; end NULL = exact-time job (unchanged). The schedule preview shows "8:00 AM – 10:00 AM".

- **QA part 1, 2026-12-05 (pushed to staging):** QA#67 (Android Save & Send notifies roster tech OR team member, edit mode, after dup check) and QA#100 (web sends both) fixed in code, not tested live (would text the tech). QA#68: web stages the parsed customer and creates it at Save (VERIFIED: no customer created by parsing).

## 2026-12-11 batch (G3)
- **QA#101 FIXED (web):** the form no longer sends description = notes, so editing a job keeps its description (Android sends notes only). notify_sms/email/push in the save body are unused by POST /jobs on both apps; the tech is notified by the separate notify-tech call after Save & Send (by design, both apps).

## 2026-12-13 batch 1 + batch 3
- Assign Technician has "Auto dispatch" (Save starts offers from the Ailot list); a job made from Paste Ticket sends from_paste. Notes have the mic; leaving with unsaved changes asks first.

## 2026-12-14 voice to job
- **New action `new-job.speak-job` (Speak Job):** mic button left of Paste Ticket on a new job (both apps; hidden when the device/browser has no speech recognition). Same "Speak the Job" box as the Dashboard; Fill Job runs the same parse and customer flow as Paste Ticket (both apps: any match opens "Returning Customer Found"; web matched Android later the same day, see below).
- **Paste Ticket parse now returns `scheduled_end_time`** (a window like "tomorrow 12 to 2" or "12-2pm"); both apps put it in Arrival window end. Spoken digits become phones; notes come back as a short summary; a missing zip is filled from Google when the street is found in the same city and state (the spoken state, else the company's state; none: no zip).
- **Android street suggestions open only while typing in the street box** (as on web). Before, a Paste Ticket or voice fill opened the list over the form and a stray tap could pick another city's address.

## 2026-12-14 Returning Customer Found on web (Android parity)
- **Web now matches Android** (David: "match it to the Android. That's how it should be."). Any Paste Ticket or Speak Job match (phone OR name; Dashboard handoff or in-form) opens the modal "Returning Customer Found": matched name, phone, address, a "Last job: JOB-xxxxx" card (title + status), then 5 options, each with Android's subtitle:
  - **Returning Customer**: attach the matched customer, notes start "⭐ RETURNING CUSTOMER", job SAVES at once.
  - **Go-Back / Warranty** / **Follow-Up**: if the customer has jobs, step 2 "Link to Previous Job?" (pick a job card, "Link & Save" or "Skip — Save Without Link", "Back"); saves with `linked_job_id` and notes "🔄 GO-BACK (WARRANTY)" / "📋 FOLLOW-UP".
  - **Create New Customer**: new customer from the PARSED name/phone/2nd phone/email + form address, job saves at once.
  - **Cancel — Clear All Fields**: clears the form, no save.
  - Closing (X / backdrop / Esc) keeps the fields; Save Job (or Save & Send, remembered) opens the choice again until one is picked. Edit mode never shows it.
- Removed: the web phone-match auto-attach ("Matched by phone") and the 2-option "Possible Existing Customer" modal. Paste Ticket icon button has aria-label "Paste Ticket" (icon only below 640px).
- VERIFIED on staging (Playwright, TEST customers): Dashboard paste phone match → Returning (JOB-00054); in-form spoken name match → Go-Back → linked JOB-00053 (JOB-00055); close then Save reopens → Follow-Up → Skip (JOB-00056); name match + new phone → Create New (JOB-00057, new customer 5550009494); Cancel clears; 375px layout fits. Android emulator (staging build) same prompt and Returning save (JOB-00058).
- Not changed: Android's save-time phone check for a MANUALLY typed phone (`checkDuplicateByPhone`) has no web twin yet.

## 2026-12-15 David's 110: past-due warning
- When the chosen customer has a signed billing agreement and a past-due balance, an amber note shows under the customer: "Past due: $X on N invoice(s). You can still book this job." It never blocks saving. New jobs only. `GET /billing-agreements/customer/:id`.
- Android: the customer screen's New Job now opens the form with that customer filled in (name, phone, email, address), same as web's customer "+". Route `jobs/new?customer={id}`. Saving attaches to the same customer (VERIFIED JOB-00072).
- VERIFIED staging web + Android emulator (TEST BizAccount QA, INV-00076 due 2026-11-20).

## 2026-12-15 David's 112: Private / Company (staging)
- New Job opens on **Private** (unchanged search and create). A two-button picker above the customer, **Private | Company** (new jobs only), switches the customer part. Switching clears a picked customer of the other kind.
- **Company**: web search is limited to business accounts (`GET /customers?type=commercial`); search also matches the contact person and location names/addresses. "Create new company" opens the quick-create as **New Company**: Company Name (stored in first_name), Contact Person, Phone, Email, HQ / Billing Address, Tax ID; saved as `type=commercial`. Android: "Company name" search field with results, plus inline Contact person, Phone, Email, Tax ID for a new company (the form's address becomes its HQ).
- Once a company is picked: **Service location** dropdown (`GET /customers/:id/locations`): HQ (the company's own address), each site ("nickname · address"), "+ Add location" (dialog: Location name, Address, City, State, Zip, Note; `POST /customers/:id/locations`; the new site is then selected). Picking a site fills the job address; the site note shows under the picker. HQ is preselected when the job address is empty or already the HQ address. Picking a business customer while on Private switches to Company.
- Save sends `service_location_id` (new job: when picked; edit: only when changed). Server copies that site's address onto the job, so the tax area follows the site's city. A location of another customer is refused (400).
- Edit Job: the picker shows for business-account jobs; changing the site rewrites the job address.
- Fix in the same pass: web job create now also passes `auto_dispatch` and `from_paste` (the web API list dropped them, so web's Auto dispatch pick never reached the server).
- VERIFIED staging: web (Playwright) JOB-00085/00086 (site + add-location), JOB-00087 (Private regression, no picker), edit with no site change keeps address/site, edit to Warehouse VB rewrites the address. Android emulator JOB-00084 (company search, HQ default, Warehouse, + Add location "TEST Office Hampton", save) and Edit to Chesapeake 2.
- Follow-up same day: typing an address by hand (street, city, state, zip, or a Places pick) clears the picked site, so the job keeps the typed address and no site link (edit sends `service_location_id` null on web, "" on Android, to unlink). Server rule: an address sent with the job wins; a site's address only fills a job sent without one. Web customer "+" on a business account now opens in Company mode with the sites (HQ preselected). VERIFIED web JOB-00090 (typed 77 Granby St kept, no site), JOB-00091 (New Company quick-create), Android JOB-00088 (Private regression), JOB-00089 (new company inline with contact + tax ID).

## 2026-12-17 David's 112 review: Private / Company toggle made small (staging)
- The Private | Company picker is now a small toggle sized to its labels (was two full-width buttons): soft beige track, the picked option a white pill with blue text, the same look as the Assign Technician tabs. Labels unchanged (David is choosing the names). Each option keeps a 44px tap area on web.
- Same toggle on New Customer and Edit Customer ("Customer Type" / TYPE) on web and Android. Web: components/ModeToggle.jsx. Android: ui/customers/CompanyLocations.kt ModeToggle (CustomerModePicker uses it).
- VERIFIED: web 390px New Job (Private, Company) and New Customer; Android emulator New Job, tap Company shows the company fields.
- 2026-12-17 David's names: the toggle reads **Personal | Business** (stored values unchanged: residential / commercial). Same words everywhere: New Job, New / Edit Customer ("New Business" / "Edit Business" titles on web), quick-create ("New Business"), Customers tab filter **All | Personal | Business** (was "Private" / "Business accounts"), customer badges "Business" (was "Business account") and "Personal" on Android (was "Private"). Android toggle: each option is a 48dp tap target, the visible track stays about 40dp (drawn 4dp in). VERIFIED web 390px (New Job, New Customer, Customers filter); Android emulator (New Job, tap 2dp above the visible track still picks Business; Customers filter + badges).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- `POST /jobs` needs "Can create new jobs". An own-only person's new job is always assigned to himself (server forces assigned_to, clears the roster tech).

## 2026-12-17 round 2 (David) - staging
- **Assign Technician:** the Self/Team/Roster/Partner/Auto tabs show only with "Can assign techs" (assign_techs). Without it web shows "Job assigned to you." (or that only someone who can assign can change it) and Android's assignment button is disabled. Server: POST /jobs refuses another tech or a roster tech without the switch (self is fine; own-only people are always forced to self); PUT refuses a changed tech.
- Android loads the person's switches in loadCurrentUser so the New Job form knows them.

## 2026-12-22 schedule pickers match (David) - staging
- New Job and Edit Job (both apps) pick Time and Arrival Window End from the same 15-minute list as Job Details (web `TimeField` select, testids `job-time` / `job-end-time`; Android `QuarterTimeDialog`). End says "No end time" and is off until a start time is picked (web). On web a saved odd time (e.g. 2:07 PM) still shows as its own option.
- Save checks end after start ("The arrival window end must be after the start time."); the server enforces it too (400). Edit with the end removed clears it on the server.
