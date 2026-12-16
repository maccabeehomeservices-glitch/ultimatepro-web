# Screen Map, Job Sources

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `job-sources` |
| `display_name` | Job Sources |
| `surfaces` | android, web |
| `route_android` | `JobSourcesScreen` + `JobSourceViewModel` (JobSourcesScreen.kt) |
| `route_web` | `/settings/job-sources` → `JobSources` (`pages/settings/JobSources.jsx`) |
| `manages_table` | `job_sources` (source contacts) + `ad_channels` + `commission_rules`, three tabs, three tables |
| `primary_actors` | owner, admin |
| `purpose` | A 3-tab manager for where jobs come from and how they pay out: **Source Contacts** (referral partners / warranty cos, with a `profit_allocation_pct` that the profit engine reads), **Ad Channels** (own-company lead channels), and **Commission Rules** (per-source tech-commission overrides). Well-matched across web and Android. |
| `last_verified` | 2026-12-15 · Job source profile (David's 102) on staging: contact person, lead numbers, how we pay them, per-source auto dispatch; source permissions (see `job-sources.profile-102`). Tested web + Android, owner/dispatcher/billing/manager. Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#11 (not tested on Android yet (emulator sign-in pending)), QA#46 (not tested on Android yet (emulator sign-in pending)). Prior: 2026-12-04 · re-verified vs staging code (QA pass): QA#46 added (Android % reads 0; contact edit + rule save broken, lists partial). Null-id dedupe and DDL flags fixed. Prior: 2026-06-06 · Tier 2.2 gating: write routes now `ownerOrAdmin`, reads stay `auth`. Prior: 2026-05-31 Stage-1 audit, commit 6147cd1. |

### load_sequence
Both load all three feeds: `GET /sources/contacts` (job_sources, active only, by name), `GET /sources/channels` (ad_channels, **seeds 7 defaults** if none exist), `GET /sources/commission-rules` (joined to source/channel names).

### gating
**Writes are `ownerOrAdmin` (Tier 2.2, 2026-06-06):** `POST/PUT/DELETE /sources/contacts`, `POST/PUT /sources/channels`, `POST/DELETE /sources/commission-rules`. **Reads stay `auth`** (the profit engine, job forms, and reports need them): `GET /sources/contacts`, `GET /sources/channels` (seed-on-read), `GET /sources/report[/export]`, `GET /sources/commission-rules`, `GET /sources/commission-rules/resolve`. Closes the prior hole where any authenticated user (incl. technician/dispatcher) could edit `profit_allocation_pct` / commission rules that set their own pay.

### profit-engine link (confirmed)
`job_sources.profit_allocation_pct` is **priority #1** for a job's source-cut in `utils/profit.js` (lines 18, 96–104): when `job.job_source_id` is set, `sourcePct = job_sources.profit_allocation_pct`. `commission_rules.tech_commission_pct` is resolved per job via `GET /sources/commission-rules/resolve` (source_contact → ad_channel → network → default).

### entry_points
- Web: Settings → "Job Sources" (`/settings/job-sources`).
- Android: "More" → Business → "Job Sources".

---

## ACTIONS

---

### `job-sources.contacts-list`
- **label:** List source contacts
- **section:** contacts
- **actors:** owner, admin
- **purpose:** Show referral/source contacts with profit allocation.
- **visibility:** Contacts tab (default).
- **route_chain:** `GET /sources/contacts` → `SELECT * FROM job_sources WHERE company_id AND is_active = true ORDER BY name`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Contact cards (name, company, phone·email, "% profit allocation").
- **failure_modes:** none.
- **parity:** MATCH, web `sourcesApi.getContacts()`; Android `repo.getSourceContacts()`.
- **status:** OK (QA#11, QA#46 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **qa:** QA#46 (OPEN, 2026-12-04, cause QA#11): `profit_allocation_pct` is DECIMAL (migrations.js:81), sent as a string; Android `as? Number` (CrmRepository.kt:818) gives 0, so the allocation line is hidden (JobSourcesScreen.kt:404). Std: web.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#11 fixed in code 2026-12-04 (not yet deployed): util/Num.kt asDouble/asInt replaces as? Number (about 41 sites) and 12 as? Double sites; not tested on Android yet (emulator sign-in pending). QA#46 fixed in code 2026-12-04 (not yet deployed): Android reads and writes decimal %; not tested on Android yet (emulator sign-in pending). Inactive/archived contacts are excluded server-side on both.

### `job-sources.contact-create`
- **label:** Add source contact
- **section:** contacts
- **actors:** owner, admin
- **purpose:** Add a job-source contact.
- **visibility:** "+ Add" (web) / FAB (Android) on the Contacts tab.
- **precondition:** name non-blank.
- **confirm:** n/a
- **route_chain:** `POST /sources/contacts` → `INSERT INTO job_sources (...)`
- **request_body:** `{name, company_name, phone, email, profit_allocation_pct, send_updates, send_closings, notes}`
- **side_effects:** inserts a `job_sources` row (`send_updates`/`send_closings` default true).
- **end_state:** New contact in list.
- **failure_modes:** 400 if name missing.
- **parity:** MATCH, identical field set and keys on both surfaces. `profit_allocation_pct` parsed to a number; `send_updates`/`send_closings` are toggles.
- **status:** OK
- **status_note:** n/a
### `job-sources.contact-edit`
- **label:** Edit source contact
- **section:** contacts
- **actors:** owner, admin
- **purpose:** Update a source contact.
- **visibility:** ✏️ per contact.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /sources/contacts/:id` → COALESCE update of all eight fields + `is_active`
- **request_body:** `{name, company_name, phone, email, profit_allocation_pct, send_updates, send_closings, notes}`
- **side_effects:** updates the `job_sources` row.
- **end_state:** Updated card.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, same endpoint + keys on both.
- **status:** OK (QA#11, QA#46 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **qa:** QA#46 (OPEN, 2026-12-04): Android edit form pre-fills 0 (JobSourcesScreen.kt:477), so saving writes profit_allocation_pct=0 and wipes the source cut the profit engine uses. Std: web.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#11 fixed in code 2026-12-04 (not yet deployed): util/Num.kt asDouble/asInt replaces as? Number (about 41 sites) and 12 as? Double sites; not tested on Android yet (emulator sign-in pending). QA#46 fixed in code 2026-12-04 (not yet deployed): Android reads and writes decimal %; not tested on Android yet (emulator sign-in pending). n/a
### `job-sources.contact-delete`
- **label:** Remove (archive) contact
- **section:** contacts
- **actors:** owner, admin
- **purpose:** Archive a source contact.
- **visibility:** 🗑 per contact, with confirm.
- **precondition:** n/a
- **confirm:** confirm modal/dialog.
- **route_chain:** `DELETE /sources/contacts/:id` → `UPDATE job_sources SET is_active = false`
- **request_body:** n/a
- **side_effects:** soft archive (won't appear in new job forms).
- **end_state:** Contact removed from the active list.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, both call `DELETE /sources/contacts/:id`; both copy says "archived, won't appear in new job forms."
- **status:** OK
- **status_note:** n/a
### `job-sources.contact-toggle`
- **label:** Toggle contact active (Android)
- **section:** contacts
- **actors:** owner, admin
- **purpose:** Flip a contact's `is_active` directly from the card.
- **visibility:** Android only, a switch on each contact card.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /sources/contacts/:id` with `{ is_active: !current }`
- **request_body:** `{ is_active }`
- **side_effects:** sets `is_active`; turning it off removes the contact from the (active-only) list.
- **end_state:** Contact toggled.
- **failure_modes:** none.
- **parity:** ANDROID-ONLY, web has no per-contact active switch (web only archives via delete). Since the list is active-only on both, toggling off behaves like archiving.
- **status:** OK
- **status_note:** n/a
### `job-sources.channels-list`
- **label:** List ad channels
- **section:** channels
- **actors:** owner, admin
- **purpose:** Show own-company lead channels.
- **visibility:** Ad Channels tab.
- **route_chain:** `GET /sources/channels` → seeds 7 defaults (Google Ads, Yelp, Facebook, Referral, Walk-in, Repeat Customer, Other) if none exist, then lists by `display_order`
- **request_body:** n/a
- **side_effects:** **first load inserts default channels** for the company (a write on a GET).
- **end_state:** Channel rows with active toggles; custom ones tagged "Custom".
- **failure_modes:** none.
- **parity:** MATCH, web `getChannels()`; Android `getAdChannels()`.
- **status:** OK
- **status_note:** The default-seeding side effect runs once per company on first GET.

### `job-sources.channel-toggle`
- **label:** Toggle ad channel active
- **section:** channels
- **actors:** owner, admin
- **purpose:** Enable/disable a channel.
- **visibility:** switch per channel.
- **route_chain:** `PUT /sources/channels/:id` with `{ is_active }`
- **request_body:** `{ is_active }`
- **side_effects:** updates `ad_channels.is_active`.
- **end_state:** Channel toggled.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, both toggle via `PUT /sources/channels/:id`.
- **status:** OK
- **status_note:** n/a
### `job-sources.channel-add`
- **label:** Add custom channel
- **section:** channels
- **actors:** owner, admin
- **purpose:** Create a custom ad channel.
- **visibility:** "+ Add Custom Channel".
- **precondition:** name non-blank.
- **confirm:** n/a
- **route_chain:** `POST /sources/channels` `{name}` → INSERT (`is_custom=true`, `display_order = max+1`)
- **request_body:** `{ name }`
- **side_effects:** inserts a custom `ad_channels` row.
- **end_state:** New channel in list.
- **failure_modes:** 400 if name missing.
- **parity:** MATCH, web `createChannel(name)`; Android `addChannel(name)`.
- **status:** OK
- **status_note:** n/a
### `job-sources.channel-rename`
- **label:** Rename custom channel
- **section:** channels
- **actors:** owner, admin
- **purpose:** Rename a custom channel.
- **visibility:** ✏️ on custom channels only (defaults can't be renamed).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /sources/channels/:id` `{name}`
- **request_body:** `{ name }`
- **side_effects:** updates the channel name.
- **end_state:** Renamed.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, both gate rename to custom channels; no delete for channels on either surface.
- **status:** OK
- **status_note:** n/a
### `job-sources.rules-list`
- **label:** List commission rules
- **section:** commission
- **actors:** owner, admin
- **purpose:** Show the default + source-specific tech-commission rules.
- **visibility:** Commission tab.
- **route_chain:** `GET /sources/commission-rules` → joined to `job_sources.name` / `ad_channels.name`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** A default-rule card + a list of source-specific rules.
- **failure_modes:** none.
- **parity:** MATCH, both split `rule_type === 'default'` from the rest; both label by source/channel/network.
- **status:** OK (QA#11, QA#46 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **qa:** QA#46 (OPEN, 2026-12-04): `tech_commission_pct` is DECIMAL (migrations.js:122); Android `as? Number` (CrmRepository.kt:905) shows "Tech keeps 0%" (JobSourcesScreen.kt:580,647). Std: web.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#11 fixed in code 2026-12-04 (not yet deployed): util/Num.kt asDouble/asInt replaces as? Number (about 41 sites) and 12 as? Double sites; not tested on Android yet (emulator sign-in pending). QA#46 fixed in code 2026-12-04 (not yet deployed): Android reads and writes decimal %; not tested on Android yet (emulator sign-in pending). n/a
### `job-sources.rule-save`
- **label:** Add / edit commission rule
- **section:** commission
- **actors:** owner, admin
- **purpose:** Set the tech-commission % for default / a source contact / an ad channel / network jobs.
- **visibility:** "+ Add Rule" / "Set Default" / ✏️.
- **precondition:** rule_type chosen; the matching source/channel selected; pct 0–100.
- **confirm:** n/a
- **route_chain:** `POST /sources/commission-rules` (UPSERT `ON CONFLICT (company_id, rule_type, job_source_id, ad_channel_id) DO UPDATE`)
- **request_body:** `{rule_type, job_source_id, ad_channel_id, tech_commission_pct, notes}`
- **side_effects:** inserts or updates a `commission_rules` row; feeds `/commission-rules/resolve` and the profit/payroll calc.
- **end_state:** Rule saved.
- **failure_modes:** 400 if `rule_type` missing or pct outside 0–100; both clients also validate client-side.
- **parity:** MATCH, same upsert endpoint + keys. Web disables the type `<select>` on edit; Android uses radio buttons; both pre-select an existing default when "Set Default" is used.
- **status:** OK (QA#11, QA#46 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#11 fixed in code 2026-12-04 (not yet deployed): util/Num.kt asDouble/asInt replaces as? Number (about 41 sites) and 12 as? Double sites; not tested on Android yet (emulator sign-in pending). QA#46 fixed in code 2026-12-04 (not yet deployed): Android reads and writes decimal %; not tested on Android yet (emulator sign-in pending). QA#46 (OPEN, 2026-12-04): Android edit pre-fills 0 and uses toInt() (JobSourcesScreen.kt:694), so saving an edited rule writes 0 (or cuts decimals). Std: web. Dedupe worry FIXED: unique key is NULLS NOT DISTINCT (migrations.js:125).

### `job-sources.rule-delete`
- **label:** Delete commission rule
- **section:** commission
- **actors:** owner, admin
- **purpose:** Remove a commission rule.
- **visibility:** 🗑 per rule (and on the default card).
- **precondition:** n/a
- **confirm:** confirm (web) / immediate (Android).
- **route_chain:** `DELETE /sources/commission-rules/:id` → hard `DELETE`
- **request_body:** n/a
- **side_effects:** permanently removes the row (not a soft delete).
- **end_state:** Rule gone.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, both hard-delete. Web shows a confirm modal ("permanently deleted"); Android deletes immediately on the trash tap.
- **status:** OK
- **status_note:** Unlike contacts (soft-archive), rules are hard-deleted. 2026-12-04: Android still deletes with no confirm (JobSourcesScreen.kt:248), open (low).

### `job-sources.back`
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

- **`profit_allocation_pct` is wired to the profit engine (confirmed).** `utils/profit.js` reads `job_sources.profit_allocation_pct` as the #1 source-cut when a job has `job_source_id` (lines 96–104), falling back to `profit_rules.source_pct` / default / 0. So editing it here directly changes profit splits.
- **RESOLVED (Tier 2.2, 2026-06-06) — owner/admin gating on `/sources/*` writes.** `POST/PUT/DELETE` on contacts, channels, and commission-rules are now `ownerOrAdmin` (sources.js:29,44,70,109,127,361,396). Reads (incl. `resolve`) stay `auth`. Techs/dispatchers can no longer edit the rules that set their own pay.
- **`GET /sources/channels` writes on read.** First load for a company INSERTs the 7 default channels, a side effect on a GET. Left at `auth` (it is a read-triggered seed, not a privileged write) so first load still seeds for any user. Harmless but unusual.
- **FIXED (2026-12-04): unique key is `NULLS NOT DISTINCT` (migrations.js:125).** Original: **Commission-rule upsert may not dedupe null-id rules.** `ON CONFLICT (company_id, rule_type, job_source_id, ad_channel_id)` relies on a unique index; for `default`/`network` rules both id columns are NULL, and under standard Postgres semantics NULLs are distinct, so the conflict target may not match → **possible duplicate default/network rules** unless the index uses `NULLS NOT DISTINCT`. **UNVERIFIED**, the `commission_rules` DDL is not in committed `db/` files. The web UI mitigates by editing an existing default instead of adding a second one.
- **FIXED (2026-12-04): DDL in migrations.js:74,116.** Original: **`job_sources` table DDL is not in committed SQL** (like `roster_techs`). Columns `name, company_name, phone, email, profit_allocation_pct, send_updates, send_closings, notes, is_active, company_id` are used consistently by the handler and both clients; **UNVERIFIED** column types.
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#11 (not tested on Android yet (emulator sign-in pending)), QA#46 (not tested on Android yet (emulator sign-in pending)).
- **QA pass 2026-12-04: QA#46 OPEN (cause QA#11).** Android reads both % columns with `as? Number` (CrmRepository.kt:818,905), gets 0, shows 0, and writes 0 back on edit. Std: web.
- **Report endpoints exist but aren't on this screen.** `sourcesApi.getReport` / `exportReport` (and `GET /sources/report[/export]`) power the Reports screen, not Job Sources, no dead buttons here.

## 2026-12-11 batch (G6)
- **Delete rule FIXED (Android):** asks first ("Delete this rule?"), like web.

## UPDATE 2026-12-15: job source profile (David's 102) + source permissions

### `job-sources.profile-102`
- **label:** Source contact form: Contact person, Numbers they send leads from, Auto dispatch their leads, Their rate, How we pay them, Pay details
- **surfaces:** web `JobSources.jsx` contact modal; Android `AddEditContactDialog` (JobSourcesScreen.kt)
- **route_chain:** `POST/PUT /sources/contacts` now also take `contact_name`, `lead_phones[]` (10-digit, one number can belong to one source only: 409), `pay_method` (check, ach, zelle, cash, card, paypal, venmo, other), `pay_details`, `auto_dispatch`. Migration `0066_job_source_profile` (job_sources columns + `jobs.lead_text`).
- **card:** shows Contact, Leads from, % allocation, Paid by, Auto dispatch.
- **gating:** add/edit/delete/on-off only with Job sources Full (both apps; Android had no gating before). Rate, How we pay them and Pay details only with the new switch `see_source_rates` (`GET /sources/meta` returns `can_see_rates`; GET /sources/contacts strips them otherwise; saves ignore them otherwise).
- **lead texts:** an inbound text (POST /api/sms/incoming) from a saved lead number runs `utils/lead-intake.js`: reads it with the Paste Ticket reader, finds or creates the customer by the phone in the text, creates an unscheduled job with that source (`source_type external_contact`, `lead_text`), notifies the office, and starts auto dispatch when the source's switch is on and the company Auto dispatch switch is on (David 2026-12-16: a source never decides which of our techs gets a job; backend 73576e2, hint text web de39b83, Android 49e7c81). TESTED staging 2026-12-16: company off + TEST Lead Source on + TEST roster tech on the list: TEST JOB-00095 not offered (no dispatch run); restored and deleted. A plain reply with no customer name, phone or address makes no job; the office gets a "Text from <source>" notice.
- **test route:** `POST /sources/contacts/:id/test-lead {text}` runs the same intake from the source's first lead number. Staging only (404 elsewhere).

### permissions (section Job sources and commissions)
- New switches: `see_source_rates` ("See source rates and how we pay them") and `settle_sources` ("Source settlement reports (send and settle)"). Owner, admin, manager and billing have both; dispatcher and technician do not.
- `GET /sources/report[/export]` and `GET /reports/source/:id` need `see_source_rates`; `POST /reports/source/:id/send` needs `settle_sources`.
- Web: Reports Job Sources tab hidden without `see_source_rates`; source report Send button hidden without `settle_sources`. Android: no source Send button exists; the Reports Sources card stays hidden on a refusal.

## 2026-12-16 David's 102: messages to the source, per event (staging)
- "Send status updates" and "Send job closings" are replaced by **Messages to this source**: Scheduled, On the way, Arrived, Job closing, Cancelled, each Automatic / Manual / Off (`notify_scheduled|en_route|arrived|completed|cancelled`, migration 0068; every existing and new source starts on Manual).
- Automatic: sent by text (source phone) and email (source email) when it happens, once per job and event (`utils/source-notify.js`, hooked into status change, complete, dispatch, arrived, first scheduling, partner close approved). Manual: a send button on Job Detail. Off: nothing.
- Old `send_updates`/`send_closings` stay on the row but send nothing (the old status-route texts are gone).
- Web + Android same rows and words. VERIFIED staging: saved from web and Android (TEST Lead Source).
