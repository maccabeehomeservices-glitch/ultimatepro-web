# Screen Map, Job Detail

> **Format:** Action-Map Schema v1. This file is the source of truth. The HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit and re-emit it. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `job-detail` |
| `display_name` | Job Detail |
| `surfaces` | android, web |
| `route_android` | `jobs/{id}` → `JobDetailScreen` (JobScreens.kt 1259–2396) |
| `route_web` | `/jobs/:id` → `JobDetail` (JobDetail.jsx, 1565 lines) |
| `primary_actors` | owner, office, tech-user (partner for shared jobs) |
| `purpose` | The operational hub for a single job, the busiest intersection of all four spines (lifecycle, money, communication, identity). Field techs execute the job (dispatch → arrive → photos → parts → charge → complete); office manages it (status, estimates, invoices, receipts, customer); owner reviews completion and profit allocation. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#1 (not tested: needs deploy), QA#2 (not tested: needs deploy), QA#19 (not tested on Android yet (emulator sign-in pending)), QA#20 (not tested: needs deploy), QA#40 (web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending)), QA#42 (not tested: needs deploy), QA#43 (web build OK, not click-tested yet); still open: QA#21, QA#41 (awaiting David's decision). Prior: 2026-12-04 · re-verified vs staging code (QA pass). FIXED since last write: Dispatch real geolocation (no 0,0), web Delete role-gated, web Send To picks any recipient (P2.36, notify-tech honors tech_id + 'both'). Added QA#1, 2, 40, 41, 42, 43, 69, 71, 72, 73, 101, 102, 103, 104, 105, 106 and the Jobs-list items QA#19, 20, 21, 70, 97, 98, 99 (all OPEN). Corrected out-of-date lines: permissions visibility (old line 384) and send-to-tech route/body/parity (old lines 404-409). Prior: 2026-07-06 · P2.1c (David field report): Android Source column shows `job_source_name ?: ad_channel_name ?: "My Company"` (own-company jobs were rendering blank) — mirrors web; locked by Maestro `regression_job_source`. Prior same day: P2.1b (David's P2.1 emulator review): Android Assigned row shows the tech/roster name via flat `roster_tech_name` (was blank for roster techs); removed the duplicate top-bar status icon; Dispatch icon mirrors web visibility (dropped the `cust_phone` gate). Locked by Maestro `regression_job_assign`. Prior: 2026-06-07 · Granular permissions Phase 2 Batch 2b: jobs own-scope enforcement. List (`GET /jobs`,`/today`) own-filtered for `jobs=edit_self` (technician sees ONLY assigned jobs); `GET/:id` + all writes/actions/parts gated `requireJobOwnership` (view/edit_self, own-job for non-full); **`POST /jobs` = `jobs:edit_self`** (techs create jobs source-less; form sets `assigned_to=self` → they own it); **DELETE + partner ops = `jobs:full`**. `/me` returns `permissions_resolved`; Option B hides the source picker on the create form (web + Android) when `jobs!=full`. **2026-06-07:** Dispatch now sends the dispatcher's real `navigator.geolocation` (real ETA) when available, or omits coords (no fake `0,0`) — backend skips ETA gracefully. Prior: 2026-06-06 earnings-review banner. |

### load_sequence

**Web** (order effects fire):
1. `GET /jobs/:id`
2. `GET /jobs/:id/parts`
3. `GET /invoices?job_id=&limit=1`
4. `GET /estimates?job_id=`
5. (Messages tab) `GET /sms/job/:id/messages` (David's 105, 2026-12-15: web inline box has a mic and 16px text and scrolls into view on focus; Android Open Conversation goes to the SMS thread, see sms-thread.composer-layout-mic)
6. (History expand) `GET /customers/:customer_id/history?exclude_job_id=`

**Android** (`loadJob` on RESUME, exact calls in JobViewModel, not yet read):
implied `GET /jobs/:id`, `GET /estimates?job_id=`, `GET /invoices?job_id=`, `GET /uploads?purpose=before_photo|after_photo`, `GET /jobs/:id/parts`, `GET /jobs/:id/completion`, `GET /roster-techs`; (tab=1) `loadCustomerHistory`; (tab=2) `loadJobMessages`.

### entry_points

- **Android:** Dashboard, Notifications, JobList, CustomerDetail (job + linked), Calendar, LiveMap, JobDetail self (linked job), push deep link `job/$id`.
- **Web:** Jobs list, Dashboard, CustomerDetail, Calendar, LiveMap, History tab (past jobs), direct URL.

---

## ACTIONS

Each action carries: label · section · actors · purpose · visibility · precondition · confirm · route_chain · request_body · side_effects · end_state · failure_modes · parity · status · status_note.

---

### `job-detail.back`
- **label:** Back (arrow)
- **section:** top-bar
- **actors:** owner, office, tech-user, partner
- **purpose:** Return to wherever the user came from.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Previous screen restored.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.dispatch`
- **label:** Navigation icon ("Dispatch")
- **section:** top-bar
- **actors:** tech-user, owner, office
- **purpose:** Tell the customer the tech is on the way; move job to en_route. The "I'm leaving now" tap.
- **visibility:** Both: `status in [unscheduled, scheduled]` (P2.1b: Android's extra `cust_phone != null` gate removed to mirror web). Backend still 400s a dispatch if the customer has no phone.
- **precondition:** Customer has a phone number (enforced backend-side: 400 if missing).
- **confirm:** Android: "Dispatch to {customer}? This will notify the customer you're on your way and update the job status to En Route." Web: "Dispatch tech to {customer}? They will receive an ETA notification."
- **route_chain:** `POST /jobs/:id/dispatch` (jobs.js 1512)
- **request_body:** Android: real device `{tech_lat, tech_lng}`. Web: hardcoded `{tech_lat:0, tech_lng:0}`.
- **side_effects:** `status-change` (→en_route), `sms-customer` (ETA), `joby-trigger`
- **end_state:** Status badge shows En Route; customer receives ETA SMS.
- **failure_modes:** `validation-reject` (400 "Customer has no phone number", web only, since it skips the gate)
- **parity:** PARTIAL, web omits the phone-presence gate; web hardcodes location 0,0 so ETA always falls back to "shortly."
- **status:** PARTIAL (old issues FIXED; QA#105 open)
- **status_note:** Web sends 0,0 location → ETA degraded; web opens dialog even with no phone → backend 400. **2026-12-04 QA pass:** Old issues FIXED: web sends the dispatcher's real `navigator.geolocation` or omits coords (JobDetail.jsx:459-478); the phone gate was dropped on Android (P2.1b) so both show the icon for unscheduled/scheduled. The `request_body`/`parity` lines above are history. **QA#105 (OPEN, low):** the web confirm reads `jobData.customer_name`, which `GET /jobs/:id` does not return (it sends `cust_first`/`cust_last`), so it always says "Dispatch tech to the customer?" (JobDetail.jsx:1523).

### `job-detail.arrived`
- **label:** CheckCircle / LocationOn icon ("Arrived")
- **section:** top-bar
- **actors:** tech-user, owner, office
- **purpose:** Tell the customer the tech has arrived; move job to in_progress. Starts the work clock (`actual_start`).
- **visibility:** `status == en_route` (both surfaces)
- **precondition:** Job is en_route.
- **confirm:** Android: "This will notify {customer} that you have arrived and update the job status to In Progress." Web: none.
- **route_chain:** `POST /jobs/:id/arrived` (jobs.js 1599)
- **request_body:** n/a
- **side_effects:** `status-change` (→in_progress), `update-record` (actual_start=NOW), `sms-customer` ("has arrived")
- **end_state:** Status In Progress; customer receives arrival SMS.
- **failure_modes:** none functional
- **parity:** PARTIAL, web lacks the confirmation dialog.
- **status:** PARTIAL
- **status_note:** Web fires immediately with no confirm; Android confirms first. **2026-12-04 QA pass:** Still OPEN (JobDetail.jsx:481-489 fires immediately; Android confirms, JobScreens.kt:1453). Tagged **QA#103**. Std: A.

### `job-detail.edit`
- **label:** Pencil
- **section:** top-bar
- **actors:** owner, office
- **purpose:** Open the job form to edit fields.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate to `jobs/:id/edit` | `/jobs/:id/edit`)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job edit form open.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.delete`
- **label:** Trash ("Archive")
- **section:** top-bar
- **actors:** owner, office (backend: managerUp)
- **purpose:** Soft-archive the job (recoverable from search). Estimates/invoices kept.
- **visibility:** `status != deleted` (web); always (android)
- **precondition:** n/a
- **confirm:** "Archive this job? The job will be moved to deleted jobs and can be retrieved from job search. Estimates and invoices will be kept." (both)
- **route_chain:** `DELETE /jobs/:id` (jobs.js 1027, managerUp)
- **request_body:** n/a
- **side_effects:** `soft-delete` (status→deleted), `navigate` (web → /jobs)
- **end_state:** Job archived; list updated.
- **failure_modes:** `permission-403` (technician hitting it, neither UI hides it by role)
- **parity:** MATCH
- **status:** PARTIAL (web FIXED, Android open)
- **status_note:** Button not role-gated client-side; a technician sees it and gets a 403. **Verified (Phase 2):** this is a *shared* wart, NOT a web↔Android divergence, Android's top-bar Delete (JobScreens.kt:1426) is unconditional too. Mirroring would mean leaving it; hiding it on web only would diverge. Stays PARTIAL (shared UX gap), not touched this commit. **2026-12-04 QA pass:** PARTLY FIXED: web now hides the trash icon unless `can('jobs','full')` (JobDetail.jsx:778), matching `DELETE /jobs/:id` = `jobs:full` (jobs.js:1200). **QA#104 (OPEN):** Android Delete is still unconditional (JobScreens.kt:1457) and a tech's 403 is swallowed. Std: W.

### `job-detail.status`
- **label:** Status badge / chip — the single status control (P2.1b removed the duplicate Android top-bar status icon; the inline badge remains the one way to change status)
- **section:** top-bar / status-chip
- **actors:** owner, office, tech-user
- **purpose:** Change job lifecycle state. The spine of the whole screen.
- **visibility:** always (clickable badge)
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `POST /jobs/:id/status` (jobs.js 796) for non-completed statuses. **Both surfaces now route `completed` → the Complete flow → `POST /jobs/:id/complete` (Path B):** Android navigates to `CompleteJobScreen`; web (Phase 1) opens the Complete modal. Web no longer posts `completed` to `/status`.
- **request_body:** `{status}` (non-completed only)
- **side_effects:** `status-change` for non-completed transitions. Completion always runs Path B (`profit-calc` three-slice + >100% guard, `earnings-write`, `job_completion_details`, `reimbursement-write`). The legacy Path A completion side-effects (`inventory-deduct`, `membership-advance`, source `sms`) only fire if `completed` is posted directly to `/status`, which neither surface now does.
- **end_state:** New status reflected; side effects per transition fire.
- **failure_modes:** none, web completion no longer bypasses the >100% guard or the parts/CC inputs; it routes through Path B exactly like Android.
- **parity:** MATCH (Phase 1), both surfaces route completion through `/complete` (guard + parts/CC); non-completed transitions share `/status`.
- **status:** OK
- **status_note:** **UPDATE 2026-12-14 (later):** card removed on web and Android, every job (David: "A closed job is closed"). Earlier the same day it was limited to partner jobs (web 208c515, Android 00d3965). Reopen checked: JOB-00063 reopened (status in_progress, reopen_jobs permission) and closed again four times; one earnings line each time. NOTE: Android has no partner closing approve section (web has it), so Android partners now have no approve path on the job; parity gap for David. **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#43 fixed in code 2026-12-04 (not yet deployed): web hides Send Receipt, Cancel and Completed on completed, cancelled and deleted jobs; web build OK, not click-tested yet. Phase 1 (2026-05-31): web's Status modal "Completed" opens the Complete modal (Path B) instead of posting to `/status`, so web vs Android now produce the same profit numbers. Caveat: Path A's `inventory-deduct`/`membership-advance`/source-`sms` are not replicated in Path B on either surface (backend follow-up).

### `job-detail.banner-received`
- **label:** "Received from {company}" banner
- **section:** banners
- **actors:** owner, office (partner-received job)
- **purpose:** Show this job was sent to you by a network partner.
- **visibility:** `sent_by_company_name|id != null`
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (informational)
- **request_body:** n/a
- **side_effects:** none
- **end_state:** Banner visible.
- **failure_modes:** none
- **parity:** MATCH in code shape, but both read the wrong field meaning (QA#40).
- **status:** OK (QA#40 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-05 (verified on staging):** QA#40 and QA#42 VERIFIED: the card shows for the sender on web and Android; web toggle and Android Save Permissions both persist tech_permissions. Follow-up fix 2026-12-05: web crashed ("Something went wrong") on a sender job because the card read techPerms before it loaded (null); now null-safe (JobDetail.jsx Toggle + handleTechPermToggle). **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#40 fixed in code 2026-12-04 (not yet deployed): sender/receiver test is now sent_to vs my company on both apps (detail and list); web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending). **2026-12-04 QA pass:** **QA#40 (OPEN, verified B):** `send-to-partner` sets `sent_by_company_id` to the SENDER itself (jobs.js:1655-1664), so the sender's copy has `sent_by` set. Android treats sender as `sent_by == null` (JobScreens.kt:2404), so the sender sees "Received from <self>"; web shows both banners (JobDetail.jsx:808,826). Correct test on both: sender = `sent_by_company_id == my company`.
### `job-detail.banner-sent-confirm`
- **label:** "Sent to {company}" banner + Confirm / Dispute
- **section:** banners
- **actors:** owner, office (partner-sender)
- **purpose:** When a partner changes a shared job's status, the sender confirms or disputes it.
- **visibility:** `sent_to_company_*` present with a pending partner_status
- **precondition:** Job has a partner status awaiting confirmation.
- **confirm:** n/a
- **route_chain:** `POST /jobs/:id/confirm-partner-status` (jobs.js 1444)
- **request_body:** `{action: 'confirm'|'dispute'}`
- **side_effects:** `update-record` (partner_status resolved), `push`
- **end_state:** Partner status confirmed or disputed.
- **failure_modes:** none
- **parity:** BROKEN on both (QA#40).
- **status:** OK (QA#40 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#40 fixed in code 2026-12-04 (not yet deployed): sender/receiver test is now sent_to vs my company on both apps (detail and list); web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending). **2026-12-04 QA pass:** **QA#40 (OPEN):** Android sender never sees Confirm/Dispute (wrong sender test). Web shows Confirm/Dispute to anyone with `sent_to_company_id` + `partner_status` (JobDetail.jsx:808-823), so the RECEIVER also gets the buttons and they 404 (route needs the sender-owned job).
### `job-detail.badge-source`
- **label:** Source badge (icon + label + commission line)
- **section:** banners
- **actors:** owner, office (commission line hidden from tech)
- **purpose:** Show where the job came from (network / contact / ad channel) and, for non-techs, the resolved commission %.
- **visibility:** when source present; commission line gated `!isTech`
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (informational, data from job row)
- **request_body:** n/a
- **side_effects:** `permission-gate` (commission line)
- **end_state:** Source shown; commission shown to owner/office only.
- **failure_modes:** none
- **parity:** PARTIAL, Android shows resolved commission %; web does not.
- **status:** PARTIAL
- **status_note:** Web omits the commission line entirely. **2026-12-04 QA pass:** Still OPEN (Android JobScreens.kt:1625; web has no badge). Tagged **QA#73** (Source/commission badge missing on W).

### `job-detail.banner-membership`
- **label:** Membership banner
- **section:** banners
- **actors:** owner, office
- **purpose:** Flag that this customer has an active membership.
- **visibility:** membership present
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none
- **request_body:** n/a
- **side_effects:** none
- **end_state:** Banner visible.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.banner-completion`
- **label:** Completion-status banner (confirmed / pending-review) → opens completion sheet
- **section:** banners
- **actors:** owner, office
- **purpose:** Show completion/confirmation state and let owner open the profit-split detail sheet.
- **visibility:** REMOVED on both apps (David 2026-12-14): a closed job is closed; anyone with the reopen permission reopens it (Update Status) to edit the closing. Partners approve closings in the partner closing section (David's 87, web).
- **precondition:** Job has a `job_completion_details` row and is a partner (agreement) job.
- **confirm:** n/a
- **route_chain:** `GET /jobs/:id/completion` (jobs.js); confirm via `POST /jobs/:id/completion/confirm`
- **request_body:** confirm: sender/owner-company only
- **side_effects:** `update-record` (confirmed_at, status=confirmed)
- **end_state:** Completion detail visible; owner can confirm.
- **failure_modes:** none on Android
- **parity:** ANDROID-ONLY, web has no completion banner/sheet and never calls these endpoints.
- **status:** PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#40 fixed in code 2026-12-04 (not yet deployed): sender/receiver test is now sent_to vs my company on both apps (detail and list); web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending). Web orphans `GET /jobs/:id/completion` and `POST /jobs/:id/completion/confirm`. **2026-12-04 QA pass:** Still OPEN: `api.js:260,263` define the calls but JobDetail.jsx never uses them. Tagged **QA#73**. Android's share uses the wrong sender test (`sent_by == null`, JobScreens.kt:1670), so each side sees the other's share (**QA#40**).

### `job-detail.banner-earnings-review`
- **label:** "Earnings pending review" banner + Approve Earnings button
- **section:** banners
- **actors:** owner, admin (Approve button); all roles see the badge
- **purpose:** Surface that a non-owner's earnings are held by the pending-review gate, and let an approver release them.
- **visibility:** `job.review_status == 'pending_review'`. The **Approve** button shows only when the approve-earnings capability passes (owner/admin today); non-approvers see the badge as informational.
- **precondition:** Gate held the earnings at completion (`require_earnings_review` ON + non-owner completer).
- **confirm:** none (single tap, reloads after).
- **route_chain:** `POST /jobs/:id/approve-earnings`
- **request_body:** none
- **side_effects:** `auth-guard` (`canApproveEarnings`), `update-record` (`review_status='approved'`), `earnings-write` via `reconcileJobEarnings` (dated approval day)
- **end_state:** Earnings released; banner clears on reload.
- **failure_modes:** `permission-403` (lacks the capability).
- **parity:** MATCH (web banner + Android banner, both approver-gated button). See `complete-job.approve-earnings`.
- **status:** OK
- **status_note:** 2026-06-06. Authority centralized in `canApproveEarnings(user, job)` (seam for the future per-actor `approve_earnings` permission).

### `job-detail.reminder-method`
- **label:** Reminder method selector (dropdown)
- **section:** reminder-row
- **actors:** owner, office
- **purpose:** Choose how the customer appointment reminder is sent (default/email/sms/both/none). None also stops the review request (text and email) this customer would get when the job is completed.
- **visibility:** 2026-12-24, both apps: shown until the job is completed, cancelled or deleted, also with no date and after the reminder was sent. (Before: Android only when scheduled and not yet sent.)
- **precondition:** Backend validates value ∈ [default, email, sms, both, none].
- **confirm:** n/a
- **route_chain:** `PATCH /jobs/:id/reminder-method` (jobs.js 1545)
- **request_body:** `{reminder_method}` ∈ [default,email,sms,both,none]. Both surfaces now send the correct key; web maps its `''` Default option → `'default'`.
- **side_effects:** `update-record`
- **end_state:** Reminder method saved. With None a line says no reminder and no review request go out.
- **failure_modes:** save refused: the choice goes back and a message shows.
- **parity:** MATCH
- **status:** OK
- **status_note:** **2026-12-24:** QA#103 closed (same visibility on both apps). Not affected by None: booking confirmation, on the way, invoice, receipt, estimate. **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#1 fixed in code 2026-12-04 (not yet deployed): joby.js skips negative-delay rules at the trigger, so only the cron sends the reminder; not tested: needs deploy. QA#2 fixed in code 2026-12-04 (not yet deployed): cron formats the reminder time in the job time zone, with a zone label; not tested: needs deploy. Phase 2 (2026-06-01): web now sends `{reminder_method: value || 'default'}` (JobDetail.jsx:513), fixing the wrong key + the `''` value. Minor remaining (not a defect): web shows the selector even without a scheduled date. **2026-12-04 QA pass:** Save still works. **QA#103 (OPEN, low):** web shows the selector always (JobDetail.jsx:852); Android only when scheduled and not yet sent. The reminder itself is broken, see `job-detail.qa1-double-reminder` and `job-detail.qa2-reminder-utc`.

### `job-detail.scheduled-display`
- **label:** Scheduled date/time
- **section:** reminder-row
- **actors:** owner, office, tech-user
- **purpose:** Show when the job is scheduled.
- **visibility:** always (display only)
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none
- **request_body:** n/a
- **side_effects:** none
- **end_state:** Date/time shown.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.source-type-assigned`
- **label:** Source / Type / Assigned (3-column row, each tappable)
- **section:** info-row
- **actors:** owner, office
- **purpose:** At-a-glance job attributes; tap any to edit.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate to edit)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Job edit form open.
- **failure_modes:** none
- **parity:** MATCH. Assigned shows the assigned user (`tech_first`/`tech_last`) XOR the roster tech (flat `roster_tech_name`), "Unassigned" when both null — both platforms (P2.1b added `roster_tech_name` to the Android `Job` model + an "Unassigned" fallback; roster-tech assignments no longer render blank on the detail). Source shows `job_source_name ?: ad_channel_name ?: "My Company"` on both platforms (P2.1c fixed the Android own-company case, which previously rendered "—" blank).
- **status:** OK
- **status_note:** n/a
### `job-detail.customer-card`
- **label:** View customer / call / email / address
- **section:** customer-card
- **actors:** owner, office, tech-user
- **purpose:** Reach the customer record, dial, email, or read the address.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate + `external-intent` dial/mailto)
- **request_body:** n/a
- **side_effects:** `navigate`, `external-intent`
- **end_state:** Customer detail / dialer / mail composer opens.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.linked-job`
- **label:** Linked Job card → View
- **section:** linked-job
- **actors:** owner, office, tech-user
- **purpose:** Jump to a linked job (go-back/warranty/follow-up).
- **visibility:** `linked_job_id != null`
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (navigate)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Linked job opens.
- **failure_modes:** none
- **parity:** ANDROID-ONLY, web has no linked-job card (web `linked_job_*` fields unused).
- **status:** PARTIAL
- **status_note:** Web missing this card. **2026-12-04 QA pass:** Still OPEN (Android JobScreens.kt:1846-1853; web never reads `linked_job_*`, though `GET /jobs/:id` returns them). Tagged **QA#73** (also Go-Back/Follow-Up links and ticket number missing on W).

### `job-detail.navigate-site`
- **label:** Navigate (Job Site)
- **section:** job-site
- **actors:** tech-user, owner
- **purpose:** Open turn-by-turn navigation to the job address.
- **visibility:** address non-blank
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (`external-intent`: google.navigation/geo on Android, maps.google.com on web)
- **request_body:** n/a
- **side_effects:** `external-intent`
- **end_state:** Maps app/tab opens to address.
- **failure_modes:** none
- **parity:** PARTIAL, web shows an "Address may be inaccurate" amber warning when `address_verified === false`; Android does not.
- **status:** OK
- **status_note:** Web-only address-verification warning is an extra, not a defect.

### `job-detail.line-items-card`
- **label:** Line Items card (job line_items + total)
- **section:** line-items
- **actors:** owner, office, tech-user
- **purpose:** Show line items recorded on the job.
- **visibility:** when job.line_items present (android)
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** none (display from job)
- **request_body:** n/a
- **side_effects:** none
- **end_state:** Items + total shown.
- **failure_modes:** none
- **parity:** PARTIAL, Android renders job line_items here; web shows line items inside the Invoice card instead (different data source).
- **status:** PARTIAL
- **status_note:** Job line_items vs invoice line_items are different sets; surfaces show different things. **2026-12-04 QA pass:** Still OPEN (Android JobScreens.kt:1873; web shows invoice items at JobDetail.jsx:1048). Tagged **QA#73**.

### `job-detail.notes`
- **label:** Notes editor (auto-save)
- **section:** notes
- **actors:** owner, office, tech-user
- **purpose:** Free-text job notes; save on focus-lost.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** Both: `PUT /jobs/:id` (Phase 2, web now uses `jobsApi.update`, mirroring Android `updateJob`).
- **request_body:** `{notes}`
- **side_effects:** `update-record`
- **end_state:** Notes saved.
- **failure_modes:** none
- **parity:** MATCH
- **status:** PARTIAL (QA#71)
- **status_note:** Phase 2 (2026-06-01): web notes auto-save switched from `PATCH /jobs/:id` (404) to `PUT /jobs/:id {notes}` via `jobsApi.update` (JobDetail.jsx:520). **2026-12-04 QA pass:** **QA#71 (OPEN):** Android sends `notes: null` when blank (JobScreens.kt:287) and `PUT /jobs/:id` uses `COALESCE($15, notes)`, so Android can't clear notes. Std: W.

### `job-detail.permissions`
- **label:** Tech / Partner permissions (read-only "Your Permissions" or editable "Partner Permissions")
- **section:** permissions
- **actors:** owner, office (editor); partner (read-only view)
- **purpose:** On a shared job, control which actions the receiving tech may perform (notes/payments/photos/parts/edit/cancel/history).
- **visibility:** Both: editable "Partner Permissions" card when `sent_to_company_id != null && sent_by_company_id == null`. **OUT OF DATE (corrected 2026-12-04):** that test assumed the sender's `sent_by_company_id` is null, but `send-to-partner` sets it to the sender (jobs.js:1655-1664), so the card does not render for the real sender (QA#40). (Phase 2 C4: web added the toggle card, mirroring Android JobScreens.kt:1870.) Android also has a read-only "Your Permissions" card on the receiver side (`sent_by_company_id != null`), still Android-only, minor.
- **precondition:** Partner-shared job (sender side).
- **confirm:** n/a
- **route_chain:** Both: `PUT /jobs/:id` (updateJob, `{tech_permissions}`).
- **request_body:** `{tech_permissions}`, 6 keys: `collect_payments, add_notes, take_photos, edit_details, cancel_job, view_history`.
- **side_effects:** `update-record`, `permission-gate`
- **end_state:** Permissions saved on the shared job; gates (e.g. `canViewHistory`) reflect after reload.
- **failure_modes:** none
- **parity:** BROKEN on both (QA#42 save ignored, QA#40 gate). Shape: both render an editable toggle card with the same 6 keys + defaults (view_history default-allow, others default-deny) and PUT `{tech_permissions}`.
- **status:** OK (QA#40, QA#42 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#42 + QA#40)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#40 fixed in code 2026-12-04 (not yet deployed): sender/receiver test is now sent_to vs my company on both apps (detail and list); web build OK, not click-tested yet; not tested on Android yet (emulator sign-in pending). QA#42 fixed in code 2026-12-04 (not yet deployed): B PUT /jobs/:id writes tech_permissions for the sender (needs jobs:full); not tested: needs deploy. Phase 2 C4 (2026-06-01): web now renders a toggle-per-key "Partner Permissions" card (JobDetail.jsx:~1125, gated `sent_to && !sent_by`, `Toggle` → `handleTechPermToggle` → `jobsApi.update` PUT → `refetch`). Keys + editor defaults mirror Android (`TECH_PERM_KEYS`), so `view_history` matches the Commit-2 `canViewHistory` gate. Web `techPerms` init normalized to the same 6 keys (dropped the legacy `add_parts`). **2026-12-04 QA pass:** Downgraded from OK. **QA#42 (OPEN, verified):** `PUT /jobs/:id` does not read `tech_permissions` (jobs.js:759-772), and no route changes them after sending, so the toggles do nothing on both apps. Fix in B. **QA#40:** the card's gate `sent_to && !sent_by` (JobDetail.jsx:1186, JobScreens.kt:1940) never passes for the real sender because B sets `sent_by` = sender.

### `job-detail.send-to-tech`
- **label:** "Send To" / "📤 Send to Tech"
- **section:** send-to-tech
- **actors:** owner, office
- **purpose:** Notify a recipient about the job, roster tech, app-user tech, or network partner.
- **visibility:** hidden when status deleted/cancelled
- **precondition:** A recipient exists.
- **confirm:** n/a
- **route_chain:** Both: partner → `POST /jobs/:id/send-to-partner`; team member / roster tech → `POST /roster-techs/notify-tech` with the picked recipient (roster-techs.js:71). (Corrected 2026-12-04; the old text said web always notified only the assigned tech.)
- **request_body:** Web notify-tech: `{job_id, tech_id, tech_type, method}`; backend now resolves the PICKED recipient from `tech_id`/`tech_type` and falls back to the assigned tech only when none is given (P2.36). `method` ∈ sms/email/both. Send-to-partner: `{partner_company_id, tech_permissions}` (web also sends `connection_id`, `notes`, which are ignored, QA#101).
- **side_effects:** `sms-tech`/`email`/`push`; partner path: `partner-visibility`, `ownership-transfer`
- **end_state:** Recipient notified; partner path shares the job.
- **failure_modes:** none fatal. (Old: "web can't notify an unassigned roster tech" is FIXED by P2.36.) Partner permission sets differ (QA#41).
- **parity:** PARTIAL, both distinguish user / roster / partner now; differences left are the partner permission grant (QA#41), ignored extra fields (QA#101) and chip filtering (QA#103).
- **status:** PARTIAL (old gap FIXED; QA#41, QA#101, QA#103 open)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#41 still OPEN, awaiting David's decision. (History: `tech_id` used to be ignored by `notify-tech`.) **2026-12-04 QA pass:** Old gap FIXED (P2.36): web lists self, team, roster and partners (JobDetail.jsx:270-295) and sends `tech_id` + `tech_type`, which `notify-tech` now honors (roster-techs.js:76,101-109); it also accepts `'both'`. **QA#41 (OPEN):** Android send-to-partner grants all permissions true incl. `edit_details`/`cancel_job` (JobScreens.kt:2377-2381); web grants conservative ones plus legacy `add_parts` (JobDetail.jsx:500-503). Std: W. **QA#101 (OPEN):** web sends `connection_id`/`notes`, ignored by send-to-partner (jobs.js:1611). **QA#103 (OPEN, low):** Android only shows chips that have a phone/email.

### `job-detail.estimates`
- **label:** Create Estimate / + Add Estimate / estimate cards
- **section:** estimates
- **actors:** owner, office, tech-user
- **purpose:** Build estimates from the job; view existing ones.
- **visibility:** "Create" when none; cards + "+ Add Estimate" when ≥1. Android (P3.1d): when estimates exist, "+ Add Estimate" is a pearl `AppButton` (no longer a ghost text link) paired on ONE row with "View Invoice" — Add Estimate left `weight(1f)`, View Invoice right `weight(1f)`; when no invoice, Add Estimate fills the row (JobScreens.kt:2029). Mirrors the empty-state "Create Estimate / View Invoice" row above it.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** load `GET /estimates?job_id=`; create = navigate (Android `estimates/build/{jobId}`, web `/estimates/new?job_id=`)
- **request_body:** n/a
- **side_effects:** `navigate`
- **end_state:** Estimate builder opens / estimate detail opens.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `job-detail.invoice`
- **label:** Add to Invoice / View Invoice (+ web inline Add Charge)
- **section:** invoice
- **actors:** owner, office, tech-user
- **purpose:** Create-or-open the job's invoice; web also adds line items inline.
- **visibility:** label toggles by whether an invoice exists
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** load `GET /invoices?job_id=`; create `POST /invoices {customer_id, job_id, line_items:[]}` → navigate. Web Add Charge: `PUT /invoices/:id {line_items}`.
- **request_body:** as above
- **side_effects:** `create-record` (invoice), `navigate`, `update-record` (line items)
- **end_state:** Invoice created/opened; charge added.
- **failure_modes:** none
- **parity:** PARTIAL, web has an inline Add-Charge line-item modal; Android adds items on the invoice screen instead.
- **status:** PARTIAL
- **status_note:** **2026-12-04 QA pass:** Downgraded from OK: **QA#73** lists inline Add Charge as missing on A (OPEN).
### `job-detail.profit-override`
- **label:** Profit Allocation Edit (Source% / Tech%)
- **section:** profit-allocation
- **actors:** owner
- **purpose:** Override the per-job profit split when the default source%+tech% conflict; live >100% guard.
- **visibility:** web only; renders default/custom split card
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /jobs/:id {profit_override, override_source_pct, override_tech_pct}`
- **request_body:** `{profit_override, override_source_pct, override_tech_pct}`
- **side_effects:** `update-record`
- **end_state:** Override saved; completion uses it.
- **failure_modes:** none (uses PUT, which exists)
- **parity:** WEB-ONLY, Android Job Detail has no override card (override may live in profit simulator / pay settings, not on this screen).
- **status:** PARTIAL
- **status_note:** Functional on web; Android lacks the on-screen equivalent. **2026-12-04 QA pass:** Downgraded from OK: **QA#73** lists Profit override as missing on A (OPEN).

### `job-detail.photos`
- **label:** Before / After photos (capture / view / delete)
- **section:** photos
- **actors:** tech-user, owner, office
- **purpose:** Document the job with categorized before/after photos.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** Both: `POST /uploads?entity_type=job&entity_id=&purpose=before_photo|after_photo` (query params + multipart `file`) → read via `GET /uploads?entity_type=job&entity_id=&purpose=…`. (Phase 2: web now mirrors Android; dropped the dead `POST /jobs/:id/photos` + the phantom `before_photos`/`after_photos` column reads.)
- **request_body:** multipart `file` + entity/purpose as **query** params.
- **side_effects:** `photo-attach` (row in `file_uploads`, purpose-tagged)
- **end_state:** Photos appear in Before/After columns.
- **failure_modes:** none
- **parity:** MATCH, both upload with query params + purpose to `/uploads` and read back via `GET /uploads?purpose=`, splitting before/after.
- **status:** PARTIAL (QA#72)
- **status_note:** Phase 2 (2026-06-01): web upload now sends `{entity_type:'job', entity_id, purpose:'${type}_photo'}` as **query** params (JobDetail.jsx:~552) and reads back via `loadPhotos()` GET `/uploads?...purpose=` (JobDetail.jsx:~537), mirroring Android `getUploads` (JobScreens.kt:262-263). The dead `/jobs/:id/photos` call and `jobData.before_photos/after_photos` reads are removed. (Per-photo delete still web-absent, minor, separate.) **2026-12-04 QA pass:** **QA#72 (OPEN):** Android deletes in one tap with no confirm (JobScreens.kt:2065,2104 → `deletePhoto`, also removes from Cloudinary); web has no photo delete. Add a confirm on A and delete on W.

### `job-detail.parts`
- **label:** Add Part / parts list / per-part delete
- **section:** parts
- **actors:** tech-user, owner, office
- **purpose:** Record parts used and who paid (company/tech), the data the profit math depends on.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET/POST/DELETE /jobs/:id/parts[/:partId]` (jobs.js 1642–1695)
- **request_body:** `{name, cost, provider}`
- **side_effects:** `create-record` / `delete-record`
- **end_state:** Parts list updated.
- **failure_modes:** none
- **parity:** MATCH
- **status:** PARTIAL (QA#102)
- **status_note:** Web appends locally without refetch (optimistic-leaning) but functionally correct. **2026-12-04 QA pass:** **QA#102 (OPEN, low):** web Add Parts has no status gate (JobDetail.jsx:1229-1235), so it shows on deleted/cancelled jobs. Std: A.

### `job-detail.charge-payment`
- **label:** Charge Payment / 💳 Charge Payment
- **section:** parts
- **actors:** tech-user, owner, office
- **purpose:** Collect payment on the job's invoice.
- **visibility:** both: `jobInvoice != null && jobInvoice.status != 'paid'` (Phase 2: web now gated like Android, no invoice → button hidden; use the Add-to-Invoice card first).
- **precondition:** An invoice exists and is unpaid.
- **confirm:** n/a
- **route_chain:** `POST /invoices/:id/payment` (Android via PaymentScreen; web via the Charge Payment modal, Phase 2).
- **request_body:** `{method, amount}` (matches the handler; the body was always correct, only the route + id were wrong).
- **side_effects:** `payment-record` (payments row, `amount_paid`/`balance_due`/`status` update, ledger, `invoice_paid` on full).
- **end_state:** Payment recorded against the invoice; balance/status reflect.
- **failure_modes:** none
- **parity:** MATCH, both record the invoice payment via `POST /invoices/:id/payment`, gated on an unpaid invoice.
- **status:** PARTIAL (QA#102)
- **status_note:** Phase 2 (2026-06-01): web `handleChargePayment` (JobDetail.jsx:519) posts `{method, amount}` to `/invoices/${jobInvoice.id}/payment` (reuses the same endpoint Android uses), button gated on an unpaid invoice (JobDetail.jsx:1196), success refetches job + reloads `jobInvoice`. The broken estimate `collect-deposit` path was abandoned (that remains a separate, untouched estimate-deposit feature). **2026-12-04 QA pass:** **QA#102 (OPEN, low):** web gate is invoice-unpaid + `payments_refunds:edit_self` only (JobDetail.jsx:1236), so Charge Payment shows on deleted/cancelled jobs. Std: A.

### `job-detail.send-receipt`
- **label:** Send Receipt / 📧 Send Receipt
- **section:** final-actions
- **actors:** owner, office
- **purpose:** Send the customer a receipt (with optional review request).
- **visibility:** hidden when status deleted/cancelled/completed (android); enabled iff invoice exists
- **precondition:** Invoice exists.
- **confirm:** n/a
- **route_chain:** navigate to invoice (Android opens invoice; web opens invoice with `openReceipt` flag → invoice send-receipt modal `POST /invoices/:id/send-receipt`)
- **request_body:** on invoice screen
- **side_effects:** `email`/`sms-customer`, `pdf-generate`
- **end_state:** Receipt sent; review link included if toggled.
- **failure_modes:** none here (the receipt modal itself works, review-request alias bug fixed in commit 6a67c97)
- **parity:** PARTIAL, web auto-opens the receipt modal via route state; Android just opens the invoice.
- **status:** OK
- **status_note:** n/a
### `job-detail.cancel`
- **label:** Cancel Job
- **section:** final-actions
- **actors:** owner, office
- **purpose:** Cancel the job; remove from tech view, keep editable by office.
- **visibility:** web: when status not deleted/cancelled (so it shows on completed, QA#43); Android: hidden on completed too
- **precondition:** n/a
- **confirm:** Both apps (David's 102, 2026-12-16): "Cancel job?" dialog with an optional Reason; Keep job / Cancel job. The status picker's Cancelled opens the same dialog.
- **route_chain:** `POST /jobs/:id/status {status:'cancelled', reason}`
- **request_body:** `{status:'cancelled', reason}` (saved as `jobs.cancel_reason`; shown in a Cancel reason card on the job)
- **side_effects:** `status-change` (→cancelled), `joby-trigger` (job_cancelled)
- **end_state:** Job cancelled.
- **failure_modes:** none
- **parity:** MATCH
- **status:** OK (QA#43 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL (QA#43)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#43 fixed in code 2026-12-04 (not yet deployed): web hides Send Receipt, Cancel and Completed on completed, cancelled and deleted jobs; web build OK, not click-tested yet. **2026-12-04 QA pass:** **QA#43 (OPEN):** web hides Cancel only for deleted/cancelled (JobDetail.jsx:697,1251), so a COMPLETED job can be cancelled. Std: A (JobScreens.kt:2181-2204).
### `job-detail.restore`
- **label:** ♻️ Restore
- **section:** final-actions
- **actors:** owner, office
- **purpose:** Restore an archived (deleted) job.
- **visibility:** `status === deleted` (web)
- **precondition:** Job is archived.
- **confirm:** n/a
- **route_chain:** `POST /jobs/:id/status {status:'unscheduled'}` (Phase 2, web now mirrors Android).
- **request_body:** `{status:'unscheduled'}`
- **side_effects:** `status-change` (deleted → unscheduled)
- **end_state:** Job restored to active (unscheduled).
- **failure_modes:** none
- **parity:** MATCH, both flip status back to `unscheduled` via `/status`.
- **status:** OK
- **status_note:** Phase 2 (2026-06-01): `jobsApi.restore` (api.js:192) now posts `/jobs/:id/status {status:'unscheduled'}` instead of the non-existent `/jobs/:id/restore` (was 404). **DRIFT corrected:** Android's restore is `restoreJob` → `repo.updateJobStatus(id,"unscheduled")` (JobScreens.kt:212), wired via `JobListCard onRestore`, the prior "mechanism not yet read" note was stale.

### `job-detail.complete`
- **label:** ✅ Completed
- **section:** final-actions
- **actors:** tech-user (submit), owner (review/approve)
- **purpose:** Lock in the job outcome and trigger profit allocation. The money spine's terminal action.
- **visibility:** Android: hidden when status deleted/cancelled/completed. Web: ALWAYS shown (QA#43)
- **precondition:** Backend runs profit pre-check; over-allocation blocks.
- **confirm:** n/a
- **route_chain:** Android: navigate `CompleteJobScreen` → `POST /jobs/:id/complete`. Web (Phase 1): Complete modal, for partner jobs renders the same parts/CC form → `POST /jobs/:id/complete` with the full split body; non-partner sends `{notes?}`.
- **request_body:** both surfaces, partner: `{parts_paid_by, parts_amount, payment_collected_by, cc_fee_amount, cc_fee_paid_by, notes?}`; non-partner: `{notes?}`. The dead `payment_method` was removed from the web body.
- **side_effects:** `profit-calc` (three-slice), `earnings-write` (`tech_earnings`, user XOR roster), `update-record` (`job_completion_details` upsert), `reimbursement-write` (if tech_reimbursement>0), `status-change` (→completed/holding/pending-review per paid+actor), `joby-trigger`, `push`
- **end_state:** Status completed (paid+owner) / pending-review (paid+non-owner) / holding (unpaid); profit allocated across source/tech/company.
- **failure_modes:** `validation-reject` (400 "Profit allocation conflict" when source%+tech%>100, pre-check guard, jobs.js 1203–1216).
- **parity:** MATCH (Phase 1), web captures parts/CC for partner jobs and sends the same body as Android; the three-slice engine sees identical inputs.
- **status:** BROKEN (QA#43)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#43 fixed in code 2026-12-04 (not yet deployed): web hides Send Receipt, Cancel and Completed on completed, cancelled and deleted jobs; web build OK, not click-tested yet. Phase 1 (2026-05-31): web Complete modal now renders the partner parts/CC form + live split calc; money math from web matches Android. The >100% guard runs in `/complete` (Path B); web's Status modal "Completed" now also routes to Path B (see `job-detail.status`). **2026-12-04 QA pass:** **QA#43 (OPEN, money):** web '✅ Completed' has no status gate (JobDetail.jsx:1261-1264), so completed, cancelled and deleted jobs can be completed again: re-runs earnings and the `job_completed` automation (possible second customer message) and can revive a cancelled job. Std: A. **QA#105:** web always shows "Job completed!" (JobDetail.jsx:403) even when B held it (see Complete Job).

### `job-detail.signature`
- **label:** Signature pad (web), REMOVED
- **section:** (removed)
- **actors:** owner, office, customer
- **purpose:** (Former) capture a signature on the job. Orphaned on both surfaces; customers sign on the invoice/estimate instead.
- **visibility:** REMOVED (2026-06-01). The web modal/state/handler/import and the Android `saveJobSignature` repo method + ApiService binding were deleted. Neither surface ever had a trigger.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** n/a (client code removed). Backend `POST /jobs/:id/signature` + `jobs.signature_url` are left in place, harmlessly unused.
- **request_body:** n/a (removed)
- **side_effects:** none
- **end_state:** n/a.
- **failure_modes:** none, the orphaned code was deleted.
- **parity:** n/a (gone from both surfaces). The live signature flows are estimate/invoice signing, which are untouched.
- **status:** REMOVED
- **status_note:** 2026-06-01 dead-code removal: web JobDetail.jsx `showSignature`/`savingSig` state, `handleCaptureSignature`, the SignaturePad modal + the JobDetail-local SignaturePad import, and `jobsApi.captureSignature` were removed; Android `CrmRepository.saveJobSignature` + the `ApiService` `@POST jobs/{id}/signature` binding were removed. `SignaturePad` the component stays (shared with estimate/invoice signing). Backend route + column untouched (no caller, no harm).

### `job-detail.tabs`
- **label:** Details / History / Messages tabs
- **section:** tabs
- **actors:** owner, office, tech-user (History gated)
- **purpose:** Switch between job details, customer history, and the SMS thread.
- **visibility:** History gated `canViewHistory` on **both** surfaces (Phase 2: web mirrors Android, tab button + panel hidden for techs without `view_history`).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** History: `GET /customers/:id/history?exclude_job_id=`. Messages: `GET /sms/job/:jobId/messages`; send `POST /sms/conversations/:id/send`.
- **request_body:** message send `{message}`
- **side_effects:** `sms-customer` (on send)
- **end_state:** Tab content shown; message sent.
- **failure_modes:** none. Web Messages send fixed (2026-05-31, [SMS-CONV]); empty-thread start disabled on both surfaces (parity-matched). History role-gating fixed (Phase 2).
- **parity:** MATCH, messaging matches Android (convId from message objects), and History is now role-gated on web too.
- **status:** PARTIAL (QA#69, QA#106)
- **status_note:** Phase 2 (2026-06-01): web now computes `canViewHistory = !isTech || tech_permissions.view_history !== false` (JobDetail.jsx:~676, mirroring Android JobScreens.kt:1438) and hides both the History tab button and panel for techs without permission. The earlier [SMS-CONV] messaging fix already resolved; this clears the last History divergence. **2026-12-04 QA pass:** **QA#69 (OPEN):** web History tab's Notes/Photos show the CURRENT job's notes and photos; Android shows past jobs' (B intent) (JobDetail.jsx:1271-1300). Std: A. **QA#106 (OPEN, low):** history dates are not in the job's time zone on either app.

### `job-detail.qa1-double-reminder`
- **label:** Customer appointment reminder (sent twice)
- **section:** reminder-row (backend)
- **actors:** system
- **purpose:** Send the customer ONE reminder before the job.
- **visibility:** automatic for scheduled jobs
- **precondition:** company `reminder_enabled` and/or the default "24h Reminder" Joby rule active
- **confirm:** n/a
- **route_chain:** cron `sendJobReminders` (utils/cron.js:143-236) + Joby `job_assigned` rules (utils/joby.js:120-140)
- **request_body:** n/a
- **side_effects:** `sms-customer` / `email` twice
- **end_state:** Customer gets one message at assignment plus the cron reminder.
- **failure_modes:** joby.js only defers rules with `delay_minutes > 0` (joby.js:128); a negative "before the job" delay fires right away at assignment.
- **parity:** backend (both apps affected)
- **status:** OK (QA#1 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#1 fixed in code 2026-12-04 (not yet deployed): joby.js skips negative-delay rules at the trigger, so only the cron sends the reminder; not tested: needs deploy. **QA#1 (OPEN, verified 2026-12-04).** Fix in B. Not checked: whether production (Seaside) has the 24h rule on.

### `job-detail.qa2-reminder-utc`
- **label:** Reminder time is 5h late
- **section:** reminder-row (backend)
- **actors:** system
- **purpose:** State the correct appointment time in the reminder.
- **visibility:** every cron reminder
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** cron `sendJobReminders` (utils/cron.js:179-180)
- **request_body:** n/a
- **side_effects:** `sms-customer` / `email` with a wrong time
- **end_state:** Time shown in server UTC (5h late for Eastern, 4h in summer).
- **failure_modes:** `toLocaleDateString`/`toLocaleTimeString` with no `timeZone`.
- **parity:** backend (both apps affected). Joby messages already use the job zone via `buildVars`.
- **status:** OK (QA#2 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#2 fixed in code 2026-12-04 (not yet deployed): cron formats the reminder time in the job time zone, with a zone label; not tested: needs deploy. **QA#2 (OPEN, verified 2026-12-04).** Fix in B: format in the job's `effective_timezone`.

### `job-detail.jobs-list-qa` (Jobs list, parked here: the Jobs list has no map page of its own)
- **label:** Jobs list filters, paging and cards
- **section:** jobs-list (entry screen)
- **actors:** office, owner, tech-user
- **purpose:** Find and open jobs.
- **visibility:** Jobs tab
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /jobs?...`
- **request_body:** n/a
- **side_effects:** read
- **end_state:** Filtered job list.
- **failure_modes:** see QA items below
- **parity:** PARTIAL. All OPEN as of 2026-12-04 (from the QA list, not each re-checked by hand):
  - **QA#19** Android status filter has no Unscheduled. Std: W. (atlas id `qa19-status-filter`, now OK: QA#19 fixed in code 2026-12-04, not yet deployed; Android status filter has Unscheduled; not tested on Android yet (emulator sign-in pending))
  - **QA#20** neither tech filter includes roster techs. (`qa20-tech-filter`, now OK: QA#20 fixed in code 2026-12-04, not yet deployed; B also matches assigned_roster_tech_id, web and Android list roster techs; not tested: needs deploy)
  - **QA#21** job filter defaults differ; **QA#98** default date chip W All, A Today. (`qa21-filter-defaults`, partial; QA#21 still OPEN, awaiting David's decision)
  - **QA#70** Android has no paging; search only filters the first 50 loaded (JobScreens.kt:187-198,843-853). Std: W. (`qa70-paging`, broken)
  - **QA#97** Android received-from-partners filter drops all other filters. Std: W. (`qa97-received-filter`, partial)
  - **QA#99** Android cards show no tech for roster-assigned jobs (`job.techName`, JobScreens.kt:1117). Std: W. (`qa99-card-tech`, partial)
- **status:** PARTIAL
- **status_note:** Added 2026-12-04 QA pass.

---

## SCREEN-LEVEL DRIFT FLAGS (from Stage-1 audit)

- **Route-404 class (web): RESOLVED (Phase 2).** Notes + tech-permissions now use `PUT /jobs/:id` (via `jobsApi.update`), and Restore now posts `/jobs/:id/status {unscheduled}` (mirroring Android), the non-existent `PATCH /jobs/:id` and `POST /jobs/:id/restore` are no longer called. (Reminder-method was a wrong-key, not a 404, also fixed.) System-wide `POST /payments/scanpay/charge` was resolved earlier ([SCANPAY-404]).
- **Two earnings paths, web side closed (Phase 1):** `/status?completed` (Path A, simple calc, no >100% guard) vs `/complete` (Path B, three-slice + guard). Web now routes completion consistently to Path B: the Status modal "Completed" opens the Complete modal (no longer posts to Path A), and the Complete modal renders parts/CC for partner jobs. Path A still exists on the backend but no web surface posts `completed` to it. Caveat: Path A's `inventory-deduct`/`membership-advance`/source-`sms` are not in Path B on either surface (backend follow-up).
- **Two `job_completion_details` models vs `tech_earnings`:** completion details still carries only 2-party `sender_earns`/`receiver_earns`; the three-slice truth lives in `tech_earnings`. Reconciliation happens in the complete handler.
- **payments.method CHECK contradiction:** two boot migrations (server.js 558–561 vs 785); the later one drops `card`/`scanpay`/`paypal`.
- **Schema-gather scatter:** live schema = union of schema.sql + migrate_*.sql + server.js IIFE + jobs.js top-level ALTERs (≥3 places).
- **Multi-invoice-per-job → "latest invoice wins" at completion (open, not fixed):** Complete Job reads `gross` from `SELECT total FROM invoices WHERE job_id ORDER BY created_at DESC LIMIT 1` (jobs.js:1219-1223). If a job ends up with **two** invoices (e.g. a charge-payment invoice + a later estimate→convert invoice), the three-slice earnings use only the latest, not the sum. Charge-payment itself won't create a duplicate (it charges the existing invoice when one exists), but the broader workflow can. Decision needed: latest-wins (accept), convert-reuses-existing, or sum-all-job-invoices.

## CORRECTIONS TO PRIOR "KNOWN FACTS" (verified against production)

- `customer_memberships` **DOES** have `plan_name`, `plan_frequency`, `plan_price` (server.js 296–298), the old rule was wrong. It also has `plan_id` (+ `custom_name/frequency/price`).
- `pricebook_categories.taxable` **DOES** exist (migrate_pricebook_taxable.sql:2). `pricebook_items.taxable` also exists.
- `payments.job_id` confirmed **absent**, rule holds.
- `review_platforms` uses `platform_name` not `name`, rule holds.
- `jobs.title` is **NOT NULL** at DB level, UI hides it but backend must supply `type || "Job"`.
- `tech_earnings` has the `(user_id IS NOT NULL) <> (roster_tech_id IS NOT NULL)` CHECK, confirmed.

- **P2.19 — arrival window on the schedule row (2026-07-07).** When `scheduled_end` is present and distinct from `scheduled_start`, the Job Detail schedule row + the jobs list row render the window ("8:00 AM – 10:00 AM zzz") instead of a single time (web `JobDetail.jsx` + `humanizeScheduled(iso,zone,endIso)`; Android `JobDetailScreen`/`JobListScreen` via `formatJobInstant`). Comms: Joby `{{job_time}}` (and the new `{{job_window}}`) render the window for windowed jobs (utils/joby.js buildVars), so tech/customer job_assigned + reminder + en-route messages state it automatically.

- **QA part 1, 2026-12-05 (pushed to staging):** QA#69 web History from other jobs + server 500 fix (text = uuid) VERIFIED on both apps; QA#70 Android server search + Load more (search VERIFIED); QA#71 Android can clear notes (VERIFIED); QA#72 confirm-before-delete on Android, delete added on web (VERIFIED); QA#122 web Camera + Gallery buttons per Before/After box (inputs VERIFIED, phone camera not yet confirmed).

## 2026-12-11 batch
- **QA#106 FIXED:** History tab dates (past jobs, estimates, invoices, notes) show in the job's time zone on both apps (web formatInJobZone, Android formatJobInstant with the job zone). Was UTC slices on Android and browser-local on web.

## 2026-12-11 batch (G3)
- **QA#102 FIXED (web):** Add Parts and Charge Payment hidden on archived/cancelled jobs (Android rule). VERIFIED on DEMO-J-013 (cancelled).
- **QA#103 FIXED (web):** Arrived asks first ("Mark as Arrived?", same text as Android); reminder selector only when the job has a date and the reminder has not gone (Android rule). VERIFIED: JOB-00022 (no date) has no selector. Arrived confirm checked in code only (no en-route job; confirming texts the customer).
- **QA#104 FIXED (Android):** Archive icon only for full jobs permission and not on archived jobs (web rule); a refused archive shows the server error. VERIFIED owner sees "Archive job".
- **QA#105 FIXED (both):** dispatch confirm names the customer (cust_first/cust_last). VERIFIED ("Dispatch tech to E2E-Cust-906001 Loop?"). Complete shows the server message ("Job marked complete, awaiting full payment" when held, "earnings pending review"); messages no longer use em dashes. Code check only (completing can text the customer).
- **QA#97 FIXED (Android):** Received from partners keeps the other filters (server ANDs partner_view with them), same as web.
- **QA#99 FIXED (Android):** job cards show the roster tech when there is no app-user tech. VERIFIED (Tina Tech on roster jobs).
- **QA#41:** VERIFIED 2026-12-05 (partner toggles); the real send is not run (it notifies the partner).

## 2026-12-11 batch (G9): button frames (QA#121, David's 73), all screens
- **Done:** every TEXT button has the pearl frame on both apps. Android: AppButton's ghost style now draws the same frame and colours; all 180 raw Material TextButtons (screens and dialogs) converted to AppButton (status colours kept as labelColor, spinners as loading). Web: Button ghost / ghost-danger / ghost-muted now use the same pearl frame (about 100 buttons); 11 hand-made text-link buttons converted (Customer form Add Phone/Add Email, Dashboard View all x2 and Full Map, Job Detail View, Live Map Refresh, Pricebook All Categories, Roster/Source/Team report Back). VERIFIED by screenshots at phone width (web customer page, Android customer page); both apps build; no page errors.
- **Next (open):** icon-only buttons (call, email, X remove, edit pencil, + in headers, back arrows, emoji action buttons on web Team Members) still have no frame. David: icons may replace text where obvious, but with the same frame. A framed icon button component per app and a sweep is next; icons whose meaning is unclear will be listed for David.

## 2026-12-13 permissions build (David, batch 2)
- GET /jobs/:id adds latest_offer {status sent|accepted|rejected|expired|cancelled|failed, tech_name, auto_accepted, sent_at, responded_at} and job_link {active, last_used_at, url (office only)}. Under Assigned: "Offer sent to X, waiting" / "Accepted by X" / "Rejected by X" / expired / "Could not reach X"; office: Send offer again / Send job text again (POST /jobs/:id/link/resend), Turn off job link (POST /jobs/:id/link/revoke). **104 (2026-12-15, staging):** the button is now an on/off switch, "Job link on" / "Job link off" (web Toggle, Android AppSwitch), shown to office (jobs full) after an accepted offer whether the link is on or off; off shows "Job link off: the tech's link does not open." Off = POST /jobs/:id/link/revoke; on = POST /jobs/:id/link/restore (new: reopens the SAME link for the tech on the job now, sends nothing; 400 if no accepted offer or no link; logs link_restored "Job link turned on"). GET /jobs/:id returns job_link {active: false, revoked_at} for an off link. Tested: web JOB-00033 off/on, same URL; Android JOB-00060 off (tech link 401) / on (tech link 200). 2026-12-14: Copy tech link (accepted + link active + url present, office jobs:full) copies job_link.url (/j/<token>) to the clipboard; web label turns "Copied" for 2 s, Android shows a "Tech link copied" toast. Link base falls back to https://ultimatepro.pro if FRONTEND_URL/APP_BASE_URL are unset. While waiting the screen refreshes every 10 s (web has no socket client).
- History tab now by permission, not role name: "Job history" card (GET /jobs/:id/events, job_history switch: offers, link actions, ...) + the customer history sections (customer_history switch); own-only people also honour tech_permissions.view_history. Approve earnings = accounting_earnings full AND approve_payout.
- Server: completed jobs lock money, technician, job type and source (409 "Reopen the job ..."), other fields need modify_done_jobs; notes, tags, photos, address stay editable. Reopen needs reopen_jobs; complete needs mark_completed. Job source / profit override fields hidden without see_job_source / see_job_profit; line-item cost hidden without see_item_cost.

## 2026-12-13 batch 1 + batch 3 (David's 84, 87, 89, 80, 81)
- 89: Source chip shows "Source rate: N%" (the source's own rate, or "(overridden)"), only with See job source.
- 84: dispatch line under Assigned: "Offering to X (2 of 4), N min left" / everyone at once / "accepted by X" / "nobody accepted"; Stop / Run auto dispatch again (POST /jobs/:id/dispatch/stop|start). Refreshes every 10 s while running.
- 87: shared partner jobs show the Partner closing card on both sides (GET /jobs/:id/closing): numbers, proposed change, Approve closing / Approve change / Reject, Change numbers (parts, card fee, who pays it, who collected, this job's split). Replaces Confirm / Dispute.
- 81: edit in place: customer name, phones, email (PUT /customers/:id with job_id), job address, city, zip, scheduled time (full row), tags, notes (Duration field removed 2026-12-19; a reschedule keeps the existing arrival-window length); saves on leaving the field; top toast (green / red + old value back); unsaved text saved on leaving; tab close warns. Completed jobs: plain line that money, technician and job type are locked until reopened (server 409); "Money saved by X at T" (money_saved). History: every save logged (field, old, new, who, when), Edits filter, close edits grouped.
- 80: mic on the notes field, spoken text on top. Web mic (2026-12-19, all mics): Stop turns it off at once even if the browser never reports the end (Edge); last words kept; browsers with no speech (Firefox) show the button and a "Voice typing does not work in this browser" message; a blocked mic says so.

## 2026-12-13 David's 76
- Photos: Before / After columns like Android, each photo square with a delete X, and two framed buttons under them: Camera (capture=environment) and Gallery.

## 2026-12-15 David's 111: hide a photo from the customer portal
- Each Before/After photo has a small tag at the bottom left: **Portal** (shows on the customer portal) or **Hidden** (red, photo dimmed on web). Tap to switch. `POST /jobs/:id/photos/portal {photo_url, hidden}` → `jobs.portal_hidden_photos`. The portal's Service History shows each completed/holding job's photos minus hidden ones. Web + Android. VERIFIED staging (JOB-00071: portal 1 photo → hide → 0 → show → 1; Android tag toggles).

## 2026-12-15 David's 112: service location (staging)
- Job Site card title adds the site name ("Job Site · TEST Warehouse VB") and shows the site note. Customer card on business-account jobs shows "Contact:" and labels the customer address "Billing". Android matches. VERIFIED web JOB-00086, Android JOB-00084.

## 2026-12-16 David's 102: source messages and keeping the source from techs (staging)
- **Source card ("Source: <name>")**, under Source/Type/Assigned. Only with `see_source_rates`, only on our own source jobs (a partner never gets it). Shows the message that fits the status (scheduled, on the way, arrived, closing for completed/holding, cancel), its setting (Automatic / Manual / Off) and when it was sent. Button "Send <closing|cancel|...> to source" (or "... again"); hidden when the setting is Off.
- **Send dialog:** ready text from `GET /jobs/:id/source-notice?event=`, editable; Text (source phone) and Email (source email) checkboxes; Copy; Send = `POST /jobs/:id/source-notice {event, text, via}`. Logged in `job_source_notices`.
- **Text:** job number, source ticket (jobs.source), customer, address; closing adds total, parts, payments by method, still owed, card fees, the source's share. Never the tech, his pay or our margin.
- **Cancel reason card** on cancelled jobs.
- **Source chip** shows the source only with `see_job_source` (else "My Company"); the server strips source fields, `lead_text` and `source` for those people and for a partner company that received the job (they see the sending company as the source). History hides source edits for them too.
- Web `components/SourceNoticeCard.jsx`, Android `ui/jobs/SourceNotice.kt`. VERIFIED staging: web JOB-00077, Android JOB-00075 (cancel with reason, automatic email, dialog).

## 2026-12-16 David's 102 items 20, 21, 24 (web + Android)
- Add Part "Supplied by": the choices come from `GET /jobs/:id/parts/options` (company setting "Who supplies parts?" + role). Job source shows only for owner, admin, office manager (manager) and dispatcher with `see_job_source`, on a job with a source; never on the roster job link (web `/j/` JobLink.jsx reads the same endpoint). POST/PUT parts return 403 for a choice not allowed. A source part reads "Job source supplied (paid back to the source)"; to anyone who may not see the source it shows as Company (list and History), and their edits keep it as source.
- A source part comes off the total first and goes back to the source in full, the same math as a tech-paid part.
- Profit Allocation (web modal, Android dialog): % or $ for Source and Tech, per-job overrides of Parts $, Card fee $ and another fee (name + $), "Preview the split" from `POST /payroll/simulate {job_id, override_*}` (server math), company keeps the rest. Saved with `PUT /jobs/:id` (override_tech_amount, override_source_amount, override_parts, override_fees, override_custom_fee, override_custom_fee_label; null clears). Card line lists what is overridden. Same locks as the % override (adjust_pay; completed job locked).

## 2026-12-16 David's answers on 102 items 20-24 (web + Android)
- Add Part "Job source" choice: no role list any more. Anyone whose own "See job source" switch is on (team profile) gets it, billing and technicians included, on a job with a source; never the roster job link. With "Company only" the choices are Company + Job source for anyone with the switch. VERIFIED by API on staging (JOB-00093): technician, billing, manager, dispatcher, admin each get source with the switch on and not with it off; owner gets it.
- Profit Allocation: Parts $ is the parts amount for the job, used for the split and the payback. One buyer on the parts list (or none: company) gets the whole override back. More than one buyer: each buyer gets back what they reported, the gap (override minus reported) goes to the company, which can go below zero. The red note is gone. Same for a Card fee $ override: each payer gets back its own fee, the company takes the gap. The preview shows "+ $X back" per side. Help text under the overrides on both apps.
- Fixed tech $: commission and hourly pay are added on top by default; the tech's pay settings decide (see payroll.md). Preview Tech line reads "Tech (fixed $X + pay on top)".
- Fixed $ after a refund: a refund that opens a balance puts the job back to holding, so the fixed $ can be changed (adjust_pay); a completed job still needs Reopen (409 locked). VERIFIED on staging JOB-00093.
- Partner closing card on Android now names who bought the parts ("Parts (sending co. $0.00, partner $100.00, paid back)"), same as web.

## 2026-12-16 David's split rule (staging: backend 455bb3b, web ab313c5, Android c6aacd4)
- Order: card fees off the total, then all parts, then the rest split by %. Whoever paid a fee or bought parts gets it back on top (no proportion logic).
- Card fee payer = who collected the card payment (payments.collected_by: company / tech / source). Card fee on cash payments is still allowed on staging for testing (pre-production list: remove).
- Partner closing card (web PartnerClosingCard, Android PartnerClosing.kt): the "Card fee paid by" select is gone; the fee goes back to the side that collected the payment, shown as "Card fee $X (paid back to ...)".

## 2026-12-16 QA#143 / QA#144 (customer texts from a job)
- Dispatch and Arrived texts now go from the company's own number and are saved on the job (sms_messages.job_id), so they show in the Messages tab on web and Android.
- When the text did not go out, the job still changes status and the message says so: web "Tech dispatched. Customer was not texted: <reason>" / "Arrived. Customer was not texted: <reason>"; Android "Job status updated to En Route. Customer was not texted: <reason>" / "Marked arrived. Customer was not texted: <reason>". Reason for a company with no number: "Your company has no texting number yet. Pick your company number in Settings, Company Profile."
- Messages tab: `GET /sms/job/:jobId/messages` shows texts tagged to this job, plus untagged texts of a thread linked to this job. Web inline send passes `job_id`; send errors show the server reason. Android opens the thread to reply (that reply is linked through the thread's latest job).
- tested: mocked contract tests (sms_own_number, 11). Live Dispatch/Arrived not run, since that texts a customer.

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Own-only: opens only his jobs (403 otherwise). "See all jobs" opens any job read only (edits still 403). `GET /jobs/:id/closing` and the estimate PDF follow the same check.

## 2026-12-17 round 2 (David, 11:25 PM: per-person switches) - staging
- **Source pill:** with no visible source (techs, partners, own-company jobs) it shows the job company's real name (job_company_name from GET /jobs/:id), not "My Company". Web + Android.
- **Bell (reminder-method):** changing it needs the switch "Change customer notifications (email / SMS)" (customer_alerts). Without it the dropdown is shown but locked (web disabled select, Android button disabled). Server: PATCH /jobs/:id/reminder-method = requireToggle('customer_alerts'), else 403.
- **Assigned / tech change:** changing the tech needs "Can assign techs" (assign_techs). PUT /jobs/:id refuses a changed assigned_to / assigned_roster_tech_id with 403 (unchanged values pass). Auto dispatch start/stop also need it (web DispatchLine / Android DispatchLine canManage).
- Defaults: team technician off, billing off, dispatcher/manager/admin/owner on; staff set to jobs Full by hand keep both until the owner sets the switch.
- Verified: web QA as TEST tech (pill shows company name, bell locked) and as owner (bell unlocked); contract test tech_permissions_1217b.

## 2026-12-17 failed texts (David, TEST job on prod) - staging
- A text that could not be sent (Twilio refused the number, or the company has no texting number) is now saved to the job and the thread with status failed, and the bubble says Not sent (web JobDetail Messages + SmsThread, Android SmsBubble). Before, only sent texts were saved, so Dispatch/Arrived to a fake number left nothing.
- Dispatch/Arrived already told the tech "Customer was not texted" in that case (never "Customer notified").

## 2026-12-18 batch 2: Close by hand + closed job split (David) - staging
- **Charge Payment always shows on an open job** (Parts row, `charge-payment-btn`, web + Android). Unpaid invoice on the job: the normal Collect Payment dialog (`POST /invoices/:id/payment`, unchanged; needs payments edit_self). No invoice, or the invoice is paid: opens **Close job by hand**. Hidden on completed, cancelled and deleted jobs (a completed job with an unpaid invoice still gets the normal payment dialog).
- **Close by hand** button (`manual-close-btn`) in the bottom action row next to Completed: open jobs only, not partner jobs (sent_to_company_id set), only for people with Jobs full + Payments full + the Mark completed switch (the server's rule). Web: full-width under Send Receipt / Cancel / Completed.
- **Dialog "Close job by hand"** (web ManualCloseModal.jsx, Android the same dialog): Amount charged ($) (`manual-close-amount`), Who collected it (chips Tech / Company, default Tech), How it was paid (chips from the company's enabled method list, GET /company/payment-methods), Parts (rows: name, cost, who supplied it; providers from GET /jobs/:id/part-options; nothing prefilled), Fees ($, optional, "Card or processing fee"), Notes. Help line: "No invoice is sent. The amounts go to the tech's report like a normal close." **Save and complete** (`manual-close-save`) = `POST /jobs/:id/manual-close {amount, collected_by, method, parts, fees, notes}`. The server makes a one-line invoice when the job has none (no invoice or receipt is sent), records the payment, adds the parts, saves a typed fee as the job's card fee (Profit Allocation override), then runs the normal close (same earnings and report math). 400 / 409 messages show in the dialog. After success: job, invoice, parts and split reload; snackbar "Job closed".
- **Profit Allocation card, closed job** (`job-split`, office only): the split the close posted (GET /jobs/:id/split): Collected, - Parts, - Card fee, - Other fee (if any), Net, Source (when the person may see the source), Tech (name, roster, %), Company, and "Paid" / "Not paid yet" for the tech share ("(custom split)" when overridden). Hidden when the split is not posted or the person only sees their own pay (403). Edit button unchanged; the block reloads after an Edit save.
- Verified (web, staging, 375px): CTEST job with a CTEST roster tech, no invoice: Charge Payment opened Close job by hand; $300 tech-collected cash, $40 company part, $9 fee: job completed, INV paid $300, split Collected $300 / Parts $40 / Card fee $9 / Net $251 / Tech 40% $100.40 / Company $150.60 / Not paid yet.

## 2026-12-19 order on Job Details (David, move only) - staging
- Details tab order, web and Android: status/schedule row, Source | Type | Assigned card, source notice card, cancel reason, **Send to Tech** (moved up from under Notes), Customer, job details, linked job, Notes, Estimates / Invoice, Before / After photos, Partner Permissions, **Profit Allocation** (moved down from under Invoice; same office-only condition), then the Add Parts + Charge Payment row, then the parts list card **under** that row (only when parts exist). The "Parts" title and "No parts added" text are gone. Same buttons, routes and conditions as before.
- Web test: tests/e2e/job-detail-order.spec.js (read only).

## 2026-12-19 Close by hand: who paid the fee (David) - staging
- Under Fees, chips "Who paid it": Company (default) / Tech, web testids manual-close-fee-company / manual-close-fee-tech, same on Android. Sent as fees_by; stored on jobs.override_fees_by (migration 0080). The fee still comes off the top before the split; Tech = paid back to the tech on the report (reimbursement), Company = the company's cost. Before this, a typed fee on a cash job always counted as the company's.

## 2026-12-19 one button for manual closing (David) - staging
- The separate "Close by hand" button (manual-close-btn) is gone on web and Android. Charge Payment is the only button: with an unpaid invoice it takes the normal payment (unchanged); with no invoice or a paid one it opens the card, now titled "Manual closing". Completed is back in the bottom row for everyone. Same route (POST /jobs/:id/manual-close).
- 2026-12-19 (David: "Keep"): Partner Permissions stays on Job Details (shown only when the job was sent to a partner company); Android moved it under the photos, same spot as web.
- **2026-12-19 Manual closing tax (David, both apps):** the amount typed is what the customer paid, tax included. New row **Tax included**: No tax / "<area> <rate>%" (or Add tax + a rate box when the job's city is in no area), with "Of the amount, $X is tax. Used when the job has no invoice yet." It starts from GET /company/tax-default (the company's tax for a company-money job when "Add tax automatically" is on; none for a tech who charges on his own). Server: the whole amount is taxed at the area rate on the one "Job total" line and the price is backed out so the invoice total is exactly the amount (POST /jobs/:id/manual-close tax_enabled, tax_rate). Shown only to people who may set tax.

## 2026-12-22 quick schedule change: start + end, 15-minute steps (David) - staging
- The "Scheduled" row is now display + a **Change** button (web testids `sched-show`, `sched-change`; Android "Change" right of "Scheduled"). It shows "start – end" when the job has an arrival window. This replaces the in-place date/time field from item 81 (which kept the old window length and had no end).
- Change opens **Change schedule** (web modal `ScheduleChangeModal`, Android AlertDialog `ScheduleChangeDialog`): Date, Time, Arrival window end. Times come from one list in 15-minute steps (12:00 AM ... 11:45 PM; no 2:07 PM). End has "No end time".
- Save: `PUT /jobs/:id {scheduled_local, scheduled_end_local}`. No end = web sends null, Android sends "" ; the server clears the old end (it used to keep it). End at or before start: "The arrival window end must be after the start time." in the dialog, and the server returns 400 with the same text.
- Tests: backend contract schedule_window_1222 (5), web e2e schedule-window.spec.js, Android .maestro/schedule_window.yaml (passed 2026-12-22 on emulator).

## 2026-12-22 David: photos upload in the background, never lost
- Picking or taking a Before/After photo no longer waits on the network. The photo is shrunk on the phone (max 2048 px, JPEG 85; a 4000x3000 8.5 MB photo becomes about 1.5 MB), kept on the phone, and shown at once as a tile with a spinner and "Uploading" under its column. The tech can leave the screen or the app; it goes up when there is signal.
- Android: kept in the app's files (photo_queue) and sent by WorkManager (needs network, retries with backoff, survives leaving the screen and the app being killed; a reboot was not tested). Camera photos are also saved to the phone's gallery; gallery picks are not copied again.
- Web: kept in the browser (IndexedDB) and sent while the app (or the job link) is open in that browser; it resumes on the next visit. A browser cannot upload while the site is closed.
- A tile that the server refused for good (not no-signal) turns red: "Not uploaded: <reason>" with Retry and Remove (Remove asks first).
- Each photo carries its own `client_id`: `POST /uploads?...&client_id=` saves it once; a resend returns the first copy (`duplicate:true`). Migration 0082 adds `file_uploads.client_upload_id` with a unique index per company.
- A failed reload no longer empties the photo columns, and on Android a failed job reload after the camera or picker no longer blanks the whole screen.
- Job link page (JobLink): same queue, scope per link token.
- VERIFIED staging 2026-12-22: Android gallery pick with no signal, and with slow network + left screen + app killed mid-upload: exactly one photo in the right spot (Android camera capture not yet run). Web Playwright photo-queue-1222 5/5: no signal, slow + leave page, reload with no signal, lost reply retry = one copy, second photo picked while the first uploads. No-duplicate on resend is proven by the server test and the web lost-reply test, not end to end on Android. Job link page uses the same queue and route but has no e2e.

## 2026-12-23 David: closed-job pay fix (staging only)
- **Closed on** row (`closed-on`) on a completed or holding job with a close date: "Closed on MMM D, YYYY". **Change** (Can reopen jobs; not on the partner receiver side) opens "Change close date" (date field, no future days) and sends `PATCH /jobs/:id/close-date {close_date}`. Only the date moves: paid stays paid, no minus line. Job History logs old date, new date and who. Invoice due dates that were the old close day follow. Android: same row (`closed-on`, `closed-on-change`), AlertDialog with the DatePickerDialog field (`close-date`, `close-date-save`).
- **Manual close** dialog: Close date field (`close-date`), first close today, a re-close opens on the original date; sent as `close_date`.
- **Partner closing card:** **Take back** (`take-back`) for the sending company, with a confirm (`take-back-confirm`). Before both sides approve the closing: the job comes back at once (`POST /jobs/:id/take-back`, "Job taken back"). After approval: it asks the partner ("Ask partner", reply `waiting_partner:true`); the partner sees "Your partner wants to take this job back. Approve or reject it." and **Approve take back**. The partner split comes off both accounts, the job reopens with no one on it. Money the partner already collected shows as owed on the partner report.
- **Send to partner:** our tech comes off the job, and their pay on it (unpaid: removed; paid: a "Job moved to PARTNER (partner), JOB-x" line on their next pay).
- **Profit Allocation, posted split (who owes whom):** a "The tech collected $X" row when the tech holds money, and the last line now comes from the server (`GET /jobs/:id/split` returns `tech_collected`, `balance`, `direction`, `settle_text`), from the same balance the tech report uses (collected by the tech, minus their pay, minus parts they paid). Not paid: "The tech owes the company $X, not paid yet" or "Tech share not paid yet: the company owes the tech $X" or "Even: nobody owes anything". Paid: "Paid: the tech paid the company $X" or "Paid: the company paid the tech $X". Web `job-split-paid`, Android `job-split-settle`.

## 2026-12-24: Take back result message (Android)
- The result of **Take back** ("Job taken back" / "Sent to your partner to approve") and of the partner's **Approve take back** ("Job given back") now shows as a pop-up on Android. It used to show only inside the partner closing card, which disappears when the job comes back, so it was never seen. Web already showed it in the snackbar. Checked on staging, both apps (web e2e take-back-1223, Android Maestro).

## 2026-12-24: follow-ups (David), staging only
- **Tags line removed** from Job details, both apps. Saved tags are kept in the data; the server still has its tag filter, and no app uses it.
- **Follow-up** sits in its place under Scheduled. With no date it is a button (`followup-add`). It opens a card with Date, Time (the 15-minute list) and "We remind the technician, not the customer." Saved, it shows like Scheduled ("Mon Dec 28, 10:15 AM") with **Change** and **Remove**. On a closed job only Remove is left, and with no date nothing shows.
- **route_chain:** `PUT /jobs/:id {follow_up_local:"YYYY-MM-DDTHH:mm"}` in the job's time zone; `""` removes it. 400 for a time that has passed, 409 on a completed, cancelled or deleted job. Logged in History. Setting a date never changes the status. A roster tech on a job link cannot set it.
- **Reminder:** the assigned technician only, headline "Follow-up: Job N", at the company's reminder time before the follow-up, through each tech's own channels, roster techs too. Reminder Off = at the follow-up time itself. Once per time and technician; a new time or a new technician gets a new one. Checked every 5 minutes; more than 1 hour late is not sent. None on a completed, cancelled or deleted job. See `utils/tech-reminders.js`.
- **Status "Follow-up"** (`follow_up`, purple) in the status list, moved by hand. The job stays open: no revenue, no pay, no review message, no closing notice. A job already closed with its pay counted is refused: "This job is already closed, with its pay counted. It cannot move to Follow-up."
- **Unchanged rules that touch it:** collecting an estimate deposit still moves the job to Holding; customer and appointment reminders go only to Scheduled jobs.
- Android: the Update Status sheet opens fully, so every status shows without dragging.
- Tests: backend follow_up_1224, web e2e follow-up-1224.spec.js, Android .maestro/follow_up.yaml.

## 2026-12-24: Send button icon (David), staging only
- Bottom row: the button reads **Send** with a receipt icon that has a $ sign, the same drawing on both apps (was "Send Receipt", cut to "Send" on a phone; web had an envelope). Screen readers hear "Send receipt". Same action as before.

## 2026-12-25: Jobs list, Unscheduled filter (David), staging only
- Picking **Unscheduled** in the filter shows every unscheduled job, whatever the date chip (it used to show only those created in the chosen dates, so on Today older ones were hidden). Picked together with other statuses, the dates still apply to those. With no status picked the list is as before.
- One rule on the server (`GET /jobs` with `status` and `activity_from` / `activity_to`), so both apps follow it. Tests: backend unscheduled_filter_1225, web e2e unscheduled-filter-1225.
- **Which day a job is under** (date chips and Home Jobs Today), David: "every change in the status changes where it sits". One rule, `utils/job-activity.js`:
  - Unscheduled: the day it was made. Scheduled: its scheduled day.
  - En route, In progress, On hold, Cancelled, Deleted: the day it moved to that status.
  - Follow-up: its follow-up date, else the day it moved to Follow-up.
  - Completed: its close date. Changing the close date moves the job. On hold with money owed after Complete Job: the close date too.
  - Moved back or reopened: the rule of its new status. A note or photo no longer moves a job.
- `jobs.status_at` (migration 0093) holds that day; a database trigger keeps it for every place that changes a status. Pay, reports and invoices do not read it. Jobs from before: archived = archive date, closed = close date, others = last change (the History never stored status changes).
- **Moved to Unscheduled**: the scheduled date, arrival window, calendar block and the sent-reminder mark are erased, so no reminder goes out for the old date. The old date stays in Job History; the follow-up date stays. Restoring an archived job also makes it Unscheduled, so its date is erased. A NEW unscheduled job made with a requested date (online booking, lead, auto dispatch) keeps that date.
- The list order uses the same day: jobs still ahead (Scheduled, Follow-up) first, then newest day first; no job repeats across pages. The card prints the day the job sits on: its appointment while that is the same day, else the day of its status ("Dec 25", next to En route). The appointment stays on Job Details.
- Own dates on purpose: the calendar (appointments), pay, reports, invoices. An unscheduled job made with a requested date sits on its creation day but prints the requested date (David's call).
- With no scheduled date, the list card shows "Created Dec 25" and Job Details "Not scheduled / Created Dec 25, 2026", both apps.
- Tests: backend status_date_1225, web e2e status-date-1225, Maestro status_dates.yaml.
