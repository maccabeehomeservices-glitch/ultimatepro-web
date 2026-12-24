# Screen Map, Automation (Ailot)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `automation` |
| `display_name` | Automation Rules (Ailot) |
| `surfaces` | android, web |
| `route_android` | `/settings/ailot` → `AilotScreen` + `AilotViewModel` (AilotScreen.kt) |
| `route_web` | `/settings/automation` → `AutomationRules` (AutomationRules.jsx, 182 lines) |
| `manages_table` | `joby_rules` (the "Joby"/Ailot automation engine rules) |
| `primary_actors` | owner, admin |
| `purpose` | View the automation rules ("Ailot") that fire when workflow events happen (job completed, invoice sent, etc.) and toggle each on/off. **Both surfaces are view + toggle only, neither can create, edit, or delete a rule** (the backend CRUD endpoints exist but no UI wires them; rules are seeded server-side). |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#1 (not tested: needs deploy); still open: QA#22 (feature build not done). Prior: 2026-12-04 · re-verified vs staging code (QA pass). QA items added: #1 (BROKEN, OPEN), #22 (partly true, OPEN). Fire-site line numbers refreshed. Prior: 2026-06-07 · Re-verified vs live code (Tier-4 audit): the rule **ENGINE is fully wired + firing** — `fireJobyRules` called on real events (jobs.js job_assigned/status-map/holding→completed, estimates.js estimate_approved, invoices.js invoice_sent/invoice_paid), immediate + cron-delayed, real Twilio/SendGrid. **Correction:** the fix-list previously implied "dead" — only the **CRUD/authoring is client-unreachable** (no create/edit/delete UI on either platform; rules seeded server-side). Engine = OK; authoring-UI = the only gap. Prior: 2026-05-31 Stage-1 audit, 6147cd1. |

### schema (confirmed, schema.sql:359–378)
`joby_rules(id, company_id, name, type CHECK('auto_dispatch','alert','reminder','cancel_flow'), trigger_event TEXT, delay_minutes, notify_customer, notify_tech, notify_owner, sms_template, email_subject, email_template, dispatch_logic CHECK('nearest','round_robin','manual','least_busy'), active, created_at)`.

### load_sequence
Both: `GET /company/joby-rules` → `SELECT * FROM joby_rules WHERE company_id ORDER BY trigger_event, delay_minutes`.

### gating
`GET /company/joby-rules` = any authenticated user. **POST / PUT / DELETE are `ownerOrAdmin`** (company.js), but only the `active`-toggle PUT is reached from any UI.

### trigger events (confirmed fire sites)
_2026-12-04 line refs: estimates.js:723; jobs.js:516, 924, 1011 (status map), 1475; invoices.js:530, 701._ Older refs: `fireJobyRules(trigger, …)` is called with: **`estimate_approved`** (estimates.js:612), **`job_assigned`** (jobs.js:430, 767), **`job_completed`** (jobs.js:1282), and via the status map (jobs.js:833) **`job_en_route` / `job_started` / `job_completed` / `job_cancelled`**, plus **`invoice_sent`** (invoices.js:463) and **`invoice_paid`** (invoices.js:593). `trigger_event` is a free-text column matched by exact string.

### entry_points
- Web: Settings → "⚡ Ailot" (`/settings/automation`).
- Android: "More" → Business → "⚡ Ailot" (`/settings/ailot`).

---

## ACTIONS

---

### `automation.list`
- **label:** List rules
- **section:** view
- **actors:** owner, admin
- **purpose:** Show all automation rules with their on/off state.
- **visibility:** on open.
- **route_chain:** `GET /company/joby-rules`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Rule cards (name, trigger, action/type, active toggle).
- **failure_modes:** none.
- **parity:** MATCH, web `companyApi.getJobyRules()`; Android `repo.getJobyRules()`. Android adds a Refresh button; web auto-loads.
- **status:** OK
- **status_note:** Rules are seeded server-side (no create UI), so the list is whatever exists for the company.

### `automation.view-detail`
- **label:** Expand rule detail
- **section:** view
- **actors:** owner, admin
- **purpose:** Inspect a rule's configuration.
- **visibility:** web, chevron expands a detail panel; Android, inline summary.
- **route_chain:**, (renders already-loaded fields)
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** Detail shown.
- **failure_modes:** none.
- **parity:** PARTIAL, **web's expandable panel shows the most:** delay, notify_customer/tech/owner, dispatch_logic, and the full SMS + email templates. **Android shows only a summary** (trigger label, action label, delay), no notify flags, no dispatch logic, no templates.
- **status:** PARTIAL (QA#22, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#22 still OPEN: feature build not done (rule authoring UI on both apps). QA#22 "A Ailot is view-only" is true for authoring and detail, but Android does have the on/off switch (AilotScreen.kt:80-87,237).
- **status_note (prior):** Both read-only; web exposes more of the rule than Android.

### `automation.toggle-active`
- **label:** Toggle rule on/off
- **section:** control
- **actors:** owner, admin
- **purpose:** Enable/disable a rule.
- **visibility:** switch per rule.
- **precondition:** owner/admin.
- **confirm:** n/a
- **route_chain:** `PUT /company/joby-rules/:id` with `{ active }`
- **request_body:** `{ active: true|false }`
- **side_effects:** updates `joby_rules.active`; an inactive rule is skipped by `fireJobyRules` (`WHERE active = true`).
- **end_state:** Rule enabled/disabled.
- **failure_modes:** 403 if not owner/admin → both surfaces revert the optimistic toggle.
- **parity:** MATCH, both do an optimistic toggle + `PUT {active}` and revert on failure. This is **the only write either surface performs.**
- **status:** OK
- **status_note:** n/a
### `automation.rule-firing`
- **label:** Rule engine (fireJobyRules)
- **section:** engine
- **actors:** system
- **purpose:** Execute matching rules when a trigger event occurs.
- **visibility:** server-side (not user-facing on this screen).
- **route_chain:** trigger site → `fireJobyRules(event, job, companyId)` → `SELECT … WHERE trigger_event = event AND active = true` → per rule: `delay_minutes>0` queues a `notifications` row (`type 'joby_pending'`, processed by cron); else `executeRule` now
- **request_body:** n/a
- **side_effects:** `executeRule` sends SMS/email to **customer** (if `notify_customer` + phone + `sms_template`), **tech** (`notify_tech`), and **owner** (`notify_owner`), filling `{{job_number}}/{{customer_name}}/{{tech_name}}/…` templates.
- **end_state:** Notifications sent (or queued).
- **failure_modes:** errors are caught/logged, not surfaced; `Promise.allSettled` prevents one send from blocking others.
- **parity:** MATCH (server, surface-agnostic).
- **status:** OK (QA#1 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#1, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#1 fixed in code 2026-12-04 (not yet deployed): joby.js skips negative-delay rules at the trigger, so only the cron sends the reminder; not tested: needs deploy. QA#1: the seeded "24-Hour Reminder to Customer" rule is `trigger_event=job_assigned`, `delay_minutes=-1440` (db/setup.js:41-45). `fireJobyRules` only queues when `delay_minutes > 0` (joby.js:120-145), so the rule fires right away at assignment instead of 24h before the visit. The cron reminder (cron.js:142-238, on when `booking_settings.reminder_enabled`, see online-booking) also sends one, so the customer gets two reminders per job.
- **status_note (prior):** **`executeRule` ignores `rule.type`**, it only acts on the `notify_*` flags + templates. So a `type:'auto_dispatch'` rule fired through here just sends notifications; the real `autoDispatch()` is a separate function invoked elsewhere, not by `executeRule`. `dispatch_logic` is likewise unused by this path.

### `automation.manage-crud`
- **label:** Add / edit / delete rule
- **section:** control
- **actors:** owner, admin
- **purpose:** Create, fully edit, or remove a rule.
- **visibility:** **none, no button on either surface.**
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** backend exists: `POST /company/joby-rules`, `PUT /company/joby-rules/:id` (full field set), `DELETE /company/joby-rules/:id` (all `ownerOrAdmin`)
- **request_body:** POST `{name, type, trigger_event, delay_minutes, notify_*, sms_template, email_subject, email_template, dispatch_logic}`
- **side_effects:** would insert/update/delete a rule.
- **end_state:** n/a
- **failure_modes:** **unreachable from the app**, neither web nor Android renders an add/edit/delete control; only the `active` toggle is wired.
- **parity:** dead, the CRUD endpoints are functional but **no audited client calls them**. Rules are seeded server-side (`db/setup.js`); users can only toggle them. Android's empty-state hint "Configure rules on the web app" is misleading, the web page can't create rules either.
- **status:** DEAD (QA#22, re-checked 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#22 still OPEN: feature build not done (rule authoring UI on both apps). Backend CRUD present but UI-orphaned on both surfaces. (UNVERIFIED whether an unaudited admin tool/seed path creates them beyond `setup.js`.)

### `automation.back`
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

- **No create/edit/delete UI on either surface.** Both web and Android are list + active-toggle only. The backend `POST`/full-`PUT`/`DELETE` for `joby_rules` exist (ownerOrAdmin) but are unreachable from the app, rules are seeded server-side (`db/setup.js`). Android's "Configure rules on the web app" empty-state hint is inaccurate.
- **Trigger-label maps are cosmetic and partly wrong.** The actually-fired events are `estimate_approved, job_assigned, job_en_route, job_started, job_completed, job_cancelled, invoice_sent, invoice_paid`. **Web's `TRIGGER_LABELS` uses `estimate_signed`** (never fired; the real event is `estimate_approved`) and `invoice_overdue`/`booking_received`/`job_status_changed` (not fired by any audited route), and it has no label for `job_started`/`job_en_route`/`estimate_approved`/`invoice_paid` → those render as raw strings. **Android's labels align better** (correct `estimate_approved`, `invoice_paid`, `job_cancelled`) but lack `job_assigned`/`job_en_route`/`job_started`. Labels don't affect firing, rules match on the stored `trigger_event` string.
- **`executeRule` ignores `type` and `dispatch_logic`.** Firing a rule only sends notifications per the `notify_*` flags + templates. A `type:'auto_dispatch'` rule does **not** auto-dispatch through `fireJobyRules`; `autoDispatch()` is a separate engine function called from the jobs route, not by `executeRule`.
- **Web's `ACTION_LABELS` don't match the `type` enum.** Web maps `create_invoice/notify_office/notify_team/schedule_followup/send_email/send_sms/auto_dispatch/notification`, but `joby_rules.type` is CHECK-constrained to `auto_dispatch/alert/reminder/cancel_flow`. Only `auto_dispatch` overlaps, so most rules show their raw `type` string. (Android's `ACTION_LABELS` are a different non-matching set too.)
- **QA#1 duplicate reminder (2026-12-04, OPEN).** Default 24h rule (job_assigned, -1440) fires at assignment because only positive delays are queued (joby.js:120-145); the cron reminder from Online Booking settings (cron.js:142-238) also sends. Two texts per job.
- **2026-12-04 re-check:** CRUD UI still absent (QA#22); web label maps still wrong (AutomationRules.jsx:11 `estimate_signed`, :20 `create_invoice`); `executeRule` still ignores `type`. All OPEN.
- **Delayed rules depend on cron.** `delay_minutes>0` writes a `joby_pending` notification row to be processed later (`utils/cron.js`); immediate rules fire inline. The toggle/list screens don't surface pending/queued state.

## 2026-12-11 batch (G7)
- **Web labels FIXED (Dec 5 rule editor):** web trigger list = Android AILOT_TRIGGERS (the fired events) with the same legacy labels; the wrong estimate_signed/create_invoice maps are gone. Still open (old, server design): executeRule does not use type or dispatch_logic.

## 2026-12-13 batch 1 (David's 84): Auto dispatch card in Ailot
- One screen (web AutoDispatchCard, Android AilotScreen): summary line, on/off, which jobs (all new / chosen sources; spam and test always skipped), ordered list of team members, roster techs and partners (role tag, drag/up/down, Sort by name, Add everyone in the default order team > roster > partners), service area per person (Everywhere / Google cities / zip + miles), In order / Closest first / Everyone at once, minutes per person (give-up = minutes x people), optional skip busy. GET/PUT /company/auto-dispatch.
- Runs for new jobs from sources and Paste Ticket (from_paste) when on, or a job whose tech picker says Auto dispatch (create or edit). ONE offer system (job_offers): roster techs by text (Accept/Reject), team members by push + text + in-app (Job offers for you on the dashboard, GET /jobs/offers/mine, POST /jobs/offers/:id/respond), partners by their office in-app. A reject moves on at once; expiry moves on (cron); after the last person the office is told and the job is marked Nobody accepted.
- Verified on staging (qa/dispatch84.js, dispatch-expiry.js).

## 2026-12-14 Voice estimates card
- **New read-only card "Voice estimates"** under Auto dispatch (both apps): "N of 200 free used this month, M left" with a bar, from `GET /ai/usage`. The allowance is per company per calendar month (company time zone), set on the server (`AI_VOICE_FREE_MONTHLY`, default 200). Past it, Speak items is refused unless the company's voice add-on is on (`companies.voice_ai_addon`, set by UltimatePro; no app screen or route changes it). Each call's real cost is logged in `ai_usage`.


## 2026-12-24: Review request after a completed job
- **One rule per company** (`joby_rules.is_review_request`, migration 0086). Its on/off here and the switch on Settings, Review Platforms are the same value. Changing the rule's "When" away from Job completed makes it an ordinary rule.
- **New placeholders, any rule to the customer:** `{{review_link}}` (a button in emails, a plain link in texts), `{{customer_first_name}}`. Listed in the rule editor on both apps. No active review link: the paragraph or line with the link is left out. A missing name or phone leaves no gap.
- **Standard text** ("How did we do") asks "How was our service?", then for the review. It names no technician (a roster tech can be another company) and no review site; the button opens the link the company set. It then says to reply if something is not right. New companies start with it; rules whose text was still exactly the old standard were moved to it. Edited text is never touched.
- **Once per job** (`jobs.review_asked_at`): completing again, or reopening and completing, sends nothing more. Switched off while a message waits: it is not sent.
- **Limits (migration 0088), each company's own, both off to start:** Hold messages at night (with the hours) and Skip old visits (days), on Settings, Review Platforms (review-platforms.md, `ask-night`, `ask-age`). They limit only this rule.
- **None on the job's bell** (job-detail.md, `reminder-method`) stops this rule for that job, text and email, also when set while the message waits. Other rules do not look at the bell.
- **When it goes out:** any time the job becomes completed, also when nothing was sold (an estimate visit). Not when a partner closes the job. Send Receipt keeps its own review block, so a customer can see both.
- **Delay:** a rule with a delay is really sent at the next 5-minute check, not after the delay (the wait is saved but not used). Old behavior, all delayed rules, OPEN.
