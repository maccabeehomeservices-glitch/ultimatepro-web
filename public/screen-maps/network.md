# Screen Map, Network (Partners)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `network` |
| `display_name` | Network (Partners) |
| `surfaces` | android, web |
| `route_android` | `network` → `NetworkListScreen`; `network/{connectionId}` → `NetworkDetailScreen`; `network/{connectionId}/report` → `PartnerReportScreen` (NetworkScreens.kt) |
| `route_web` | `/network` → `Network` (Network.jsx, 599 lines; detail is an in-page modal) |
| `primary_actors` | owner, admin |
| `purpose` | The contractor-network hub: share your UCM ID, find/invite partners, accept/decline invites, negotiate a bilateral revenue-split agreement (`sender_keeps_pct` + `receiver_keeps_pct` = 100), pause partnerships, and run/send a per-partner revenue report. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#9 (not tested on Android yet (emulator sign-in pending)), QA#10 (not tested on Android yet (emulator sign-in pending)), QA#11 (not tested on Android yet (emulator sign-in pending)), QA#26 (not tested: needs deploy), QA#53 (tested on web (web panel); Android not tested yet (emulator sign-in pending)), QA#54 (tested on web; server half needs deploy). Prior: 2026-12-04 · re-verified vs staging code (QA pass). QA items added: #9, #10, #26, #53, #54, #92, #96 (all OPEN). Prior: 2026-06-07 · Tier 3 Batch 1: web connection accept/decline wired (Network detail modal, recipient-only) → `networkApi.respond` → `PUT /network/connections/:id/respond`; mirrors Android. Agreement respond was already working. Prior: 2026-05-31 Stage-1 audit, 79940c8. |

### load_sequence
`GET /network/my-id` (your UCM id) + `GET /network/connections` (list). Detail: `GET /network/connections/:id` + `GET /network/agreements/:connection_id`.

### entry_points
- Both: More/Settings → Network. Jobs are forwarded to partners via Job-Detail "Send To" (uses the active agreement's split on completion).

---

## ACTIONS

---

### `network.my-ucm-id`
- **label:** Your UCM ID (copy)
- **section:** connect
- **actors:** owner, admin
- **purpose:** Share your `ultimatecrm_id` so partners can find you.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /network/my-id`
- **request_body:** n/a
- **side_effects:** clipboard copy.
- **end_state:** UCM id copied.
- **failure_modes:** none.
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `network.search-connect`
- **label:** Find a Contractor → Search + Connect
- **section:** connect
- **actors:** owner, admin
- **purpose:** Find a company by phone / email / UCM ID and send a connection invite.
- **visibility:** always
- **precondition:** a search value.
- **confirm:** n/a
- **route_chain:** `GET /network/search?q&type` → `POST /network/connections/invite`
- **request_body:** invite `{ search_value, search_type }` (`search_type` ∈ phone | email | ultimatecrm_id)
- **side_effects:** inserts a `contractor_connections` row (status `pending`, canonical company_a/company_b ordering by UUID); re-invites a previously `declined` connection.
- **end_state:** Invite sent.
- **failure_modes:** `404` no company with that field; `400` invite-yourself; `409` connection already exists (non-declined).
- **parity:** MATCH, both search by the three key types and invite.
- **status:** OK
- **status_note:** n/a
### `network.connection-respond`
- **label:** Accept / Decline a connection invite
- **section:** connect
- **actors:** owner, admin (the invitee)
- **purpose:** Respond to an incoming partnership invite.
- **visibility:** Both — Android NetworkDetailScreen + web Network detail modal (Accept/Decline, shown to the non-inviting recipient). _(2026-06-07: web wired — was Android-only.)_
- **precondition:** connection `status='pending'` and you are NOT the inviter.
- **confirm:** n/a
- **route_chain:** `PUT /network/connections/:id/respond`
- **request_body:** `{ action }` (accept | decline)
- **side_effects:** status → `active` (accept) or `declined` (decline); 403 if the inviting party tries to respond.
- **end_state:** Connection active/declined.
- **failure_modes:** `403` inviter responding to own invite; `400` not pending.
- **parity:** MATCH (fixed 2026-06-07). _Old text: ANDROID-ONLY, web never called it._ Re-checked 2026-12-04: web Accept/Decline is wired for the recipient (Network.jsx:373).
- **status:** OK
- **status_note:** Web gap closed 2026-06-07, still in place 2026-12-04.

### `network.pause`
- **label:** Pause / Resume Partnership
- **section:** connect
- **actors:** owner, admin
- **purpose:** Toggle a partnership between active and paused.
- **visibility:** detail (web "Pause Partnership"; Android pause).
- **precondition:** status ∈ active | paused.
- **confirm:** web confirm view.
- **route_chain:** `PUT /network/connections/:id/pause`
- **request_body:** none
- **side_effects:** toggles status active↔paused.
- **end_state:** Partnership paused/resumed.
- **failure_modes:** `400` if not active/paused.
- **parity:** MATCH
- **status:** OK
- **status_note:** n/a
### `network.agreement-propose`
- **label:** Propose Agreement (revenue split)
- **section:** agreement
- **actors:** owner, admin
- **purpose:** Propose the bilateral revenue split + who gets reviews.
- **visibility:** detail, when no active/pending agreement (web) / always (Android).
- **precondition:** connection `status='active'`.
- **confirm:** propose form (your % + reviews-go-to + notes).
- **route_chain:** `POST /network/agreements`
- **request_body:** `{ connection_id, sender_keeps_pct, receiver_keeps_pct, review_goes_to, notes }`, web computes `receiver_keeps_pct = 100 − sender`.
- **side_effects:** **validates `sender_keeps_pct + receiver_keeps_pct == 100`** (else 400); auto-declines any existing `pending` agreement; inserts a `contractor_agreements` row (status `pending`). These `sender_keeps_pct`/`receiver_keeps_pct` are exactly what the Job-Complete partner split applies to `net`.
- **end_state:** Agreement proposed.
- **failure_modes:** `400` pct sum ≠ 100; `400` connection not active.
- **parity:** MATCH, both propose with a bilateral split + `review_goes_to` ∈ sender|receiver|both.
- **status:** OK (QA#54 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#54, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#54 fixed in code 2026-12-04 (not yet deployed): B buildReport and web Network read "accepted"; tested on web; server half needs deploy. QA#54: web looks for an agreement with status `active` (Network.jsx:221), but B sets `accepted` (network.js:298). Web never shows the accepted split and keeps offering "Propose Agreement". B `buildReport` has the same filter (network.js:400), so the report/PDF says no active agreement. Std: A.
### `network.agreement-respond`
- **label:** Accept / Decline an agreement
- **section:** agreement
- **actors:** owner, admin
- **purpose:** Respond to a pending revenue-split proposal.
- **visibility:** detail, when a `pending` agreement exists.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /network/agreements/:id/respond`
- **request_body:** `{ action }` (accept | decline; Android also supports counter)
- **side_effects:** sets the agreement `accepted`/`declined`; an accepted agreement becomes the active split used on partner-job completion.
- **end_state:** Agreement accepted/declined.
- **failure_modes:** none observed.
- **parity:** PARTIAL, both accept/decline; Android additionally can counter (`{action:"counter", counter_sender_pct, counter_receiver_pct, counter_notes}`, NetworkScreens.kt:195-214).
- **status:** PARTIAL (QA#92, 2026-12-04, OPEN)
- **status_note:** QA#92: web Network has no Counter control. Std: A.

### `network.qa9-agreement-pct-android`
- **label:** Agreement % shown (Android)
- **section:** agreement
- **actors:** owner, admin
- **purpose:** Show the agreed split on the connection list and detail.
- **visibility:** Android NetworkListScreen + NetworkDetailScreen.
- **route_chain:** `GET /network/connections` · `GET /network/agreements/:connection_id`
- **side_effects:** read-only.
- **end_state:** Android shows 0% / 0% (web shows 60/40).
- **failure_modes:** B returns pct columns as numeric strings; Android reads `(x as? Number) ?: 0.0` (NetworkScreens.kt:235-236,257-258). A Counter form also pre-fills from 0.
- **parity:** DIVERGENT, Std: W. Same root cause as QA#11.
- **status:** OK (QA#9, QA#11 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#9, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#9 fixed in code 2026-12-04 (not yet deployed): Android reads agreement % with util/Num.kt asDouble; not tested on Android yet (emulator sign-in pending). QA#11 fixed in code 2026-12-04 (not yet deployed): util/Num.kt asDouble/asInt replaces as? Number (about 41 sites) and 12 as? Double sites; not tested on Android yet (emulator sign-in pending). QA#9.
### `network.partner-report-view`
- **label:** View Report (run partner report)
- **section:** report
- **actors:** owner, admin
- **purpose:** Per-partner revenue/earnings over a date range.
- **visibility:** detail "View Report" (web) / `PartnerReportScreen` (Android).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /network/connections/:id/report?date_from&date_to`
- **request_body:** n/a
- **side_effects:** read-only (jobs + sender/receiver earnings + totals).
- **end_state:** Report shown.
- **failure_modes:** none.
- **parity:** DIVERGENT, both call the legacy connection report, and both misread it.
- **status:** BROKEN (QA#10, QA#53, QA#96, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#10 fixed in code 2026-12-04 (not yet deployed): Android partner report calls /reports/partner and normalizes the fields; not tested on Android yet (emulator sign-in pending). QA#53 fixed in code 2026-12-04 (not yet deployed): Android and the web Network panel use /reports/partner; tested on web (web panel); Android not tested yet (emulator sign-in pending). QA#96: B returns `{connection, period, jobs, summary}`; the web panel reads `total_jobs`/`sender_earnings`/`receiver_earnings`/`total_revenue` off the top level (Network.jsx:211-213,609-635), so it always shows "Total Jobs 0" and no money. QA#10: Android reads `summary.total_invoiced/your_total/their_total` and job `invoice_total/your_split` (NetworkScreens.kt:1102-1106,1174); B sends `total_gross/our_total_earnings/their_total_earnings` and `job_total/our_earnings`. QA#53: Network (both) uses legacy `/network/connections/:id/report`; web Reports uses `/reports/partner`, so totals differ. Std: `/reports/partner` on both.
### `network.partner-report-send`
- **label:** Send Partner Report
- **section:** report
- **actors:** owner, admin
- **purpose:** Email a partner their revenue report (PDF).
- **visibility:** Android `PartnerReportScreen` ("Send Report"). **On web, partner-report send lives in the Reports module's Partners tab**, not the Network screen.
- **precondition:** n/a
- **confirm:** send dialog.
- **route_chain:** `POST /network/connections/:id/report/send`
- **request_body:** `{ date_from, date_to, recipient_email? }`
- **side_effects:** emails a PDF to the office (+ optional partner).
- **end_state:** Report sent.
- **failure_modes:** none observed.
- **parity:** ANDROID-ONLY (on this screen), web's Network detail only has "View Report"; web sends partner reports from `/reports` (Partners tab).
- **status:** OK (QA#53, QA#54 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL (QA#53, QA#54, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#53 fixed in code 2026-12-04 (not yet deployed): Android and the web Network panel use /reports/partner; tested on web (web panel); Android not tested yet (emulator sign-in pending). QA#54 fixed in code 2026-12-04 (not yet deployed): B buildReport and web Network read "accepted"; tested on web; server half needs deploy. This legacy PDF comes from `buildReport`, which filters agreements by `status='active'` (network.js:400), so it prints no split (QA#54), and it is not the `/reports/partner` settlement (QA#53). Std: `POST /reports/partner/:id/send`.

### `network.qa26-self-connection`
- **label:** Own company listed as a connection
- **section:** connect
- **actors:** owner, admin
- **purpose:** The connection list and the Send-To partner picker should only list other companies.
- **visibility:** Network list; Job Detail Send-To picker (`active-simple`).
- **route_chain:** `GET /network/connections` · `GET /network/connections/active-simple`
- **side_effects:** read-only.
- **end_state:** the company appears as its own partner.
- **failure_modes:** invite blocks self (network.js:133), but neither list query excludes `company_a_id = company_b_id` (network.js:26-58,62-80).
- **parity:** both surfaces.
- **status:** OK (QA#26 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL (QA#26, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#26 fixed in code 2026-12-04 (not yet deployed): B network lists exclude the self-connection; not tested: needs deploy. Seen on Android ("Demo Door Co" as its own Active connection). Root cause not confirmed from code: the DDL has `UNIQUE(company_a_id, company_b_id)` but no CHECK that they differ (db/migrate_network.sql:17-26), so a seed/test self row is possible. Fix: filter in B (and add a CHECK).
---

## SCREEN-LEVEL DRIFT FLAGS

- ~~**Web can't accept/decline a connection invite**~~ **FIXED 2026-06-07** — the web Network detail modal now shows Accept/Decline for an incoming connection request (recipient only, gated `invited_by !== company.id`) → `networkApi.respond` → `PUT /network/connections/:id/respond`. Mirrors Android; agreement respond was already wired.
- **Partner-report send is split by surface**, Android sends from the Network screen (`PartnerReportScreen`); web sends from the Reports module's Partners tab (same `POST /network/connections/:id/report/send`).
- **Bilateral split is enforced server-side**, `sender_keeps_pct + receiver_keeps_pct` must equal 100; proposing auto-declines the prior pending agreement; the accepted split is the one Job-Complete applies to partner `net`.
- **Web detail is a modal; Android uses dedicated screens** (NetworkDetailScreen + PartnerReportScreen).
- **UNVERIFIED:** Android counter-offer body shape on `agreement-respond`; whether any web notification path lets a web user accept a connection invite outside this screen. _2026-12-04: counter body confirmed (NetworkScreens.kt:195-214 matches network.js:278)._
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#9 (not tested on Android yet (emulator sign-in pending)), QA#10 (not tested on Android yet (emulator sign-in pending)), QA#11 (not tested on Android yet (emulator sign-in pending)), QA#26 (not tested: needs deploy), QA#53 (tested on web (web panel); Android not tested yet (emulator sign-in pending)), QA#54 (tested on web; server half needs deploy).
- **2026-12-04 QA pass (all OPEN):** QA#54 (web + B buildReport look for agreement `active`, B sets `accepted`), QA#9 (Android 0%/0%), QA#10 (Android report field names), QA#96 (web report panel always 0), QA#53 (legacy report endpoint vs `/reports/partner`), QA#92 (web has no Counter), QA#26 (own company listed).

### P2.31a — Update A receiver-side (built 2026-07-09; spec: backend/specs/P2.31a-update-a.md)
The partner RECEIVER-side flow now functions end-to-end (was largely unbuilt/broken):
- **SEND FIX:** `POST /jobs/:id/send-to-partner` filtered the agreement by `status='active'` (never a valid agreement status → every send 400'd); now `status='accepted'`. `partner_status` is set NULL at send (was 'pending').
- **RECEIVER can act on a shared job** — `PUT /jobs/:id` (edit) + `POST /invoices/:id/payment` are reachable by the receiver (`sent_to_company_id`), gated by the sender's `tech_permissions`: `edit_details` OFF → 403, `collect_payments` OFF → 403. Sender is never gated; a third company 404s.
- **7 per-job tech toggles** (`jobs.tech_permissions`, set at send): add_notes, collect_payments, take_photos, add_parts, edit_details, cancel_job, **view_history** (Job History tab visibility — UI-gated, role-scoped). Backend-enforced today: edit_details + collect_payments.
- **Confirm/dispute (Job Detail, sender banner):** a receiver's `/complete` lands as `jobs.partner_status` (the proposed status), NOT the real status; the sender's Job Detail shows **Confirm/Dispute** when `partner_status` is non-NULL. `POST /:id/confirm-partner-status {action}` — CONFIRM applies partner_status→real status + clears + confirms the settlement `cd` (so `/reports/partner` surfaces it); DISPUTE clears + appends a note, real status unchanged.
- **Settlement** (`/reports/partner`) mirrors both companies to the cent (e.g. 60/40 net 870 → sender 507 / receiver 333; balance ∓333). Verified via partner_receiver_p231a.test.js (9) + real-surface E2E.
- FILED P2.33: `edit_details` currently grants full-field receiver write (incl. money-override fields) — David to rule on field granularity.

## 2026-12-11 batch (G7)
- **QA#92 FIXED (web):** pending agreement has Counter (Sender keeps % / Receiver keeps %, auto-balance to 100, notes) sending {action:counter, counter_sender_pct, counter_receiver_pct, counter_notes}, same as Android. Code + build check (no pending agreement on staging; sending notifies the partner).

## 2026-12-13 permissions build (David, batch 2)
- New 10th section **Partners** = 3 switches: partners_send (send jobs), partners_manage (connections, splits, partner permissions, agreements), partners_settle (partner reports + send). Web /network route and the Network nav entry need any of the three (RequirePermission partners); server GET connections/agreements need any, writes need partners_manage, reports partners_settle; POST /jobs/:id/send-to-partner needs partners_send.
- Server now enforces on the partner's side: notes, photos (incl. /uploads) and parts (default on) per the sender's settings; a receiver without edit details may still add notes; edit details never touches money (P2.33). Cancel stays refused for a receiver.

## 2026-12-13 batch 1 (David's 87): partner closings need both sides
- Partner closes -> the sending company is told and must Approve closing; either side may change parts, card fee, who pays it, who collected, or this job's split, before or at closing; the other side approves or rejects; the job stays open until both agree (POST /jobs/:id/closing/propose|approve|reject). Both read the same numbers. Partner report lists waiting jobs. The partner split counts the card fee once (was taken twice). Verified on staging with a TEST partner company (qa/partner87.js).

## 2026-12-15 David's 102 C
- Android Partner Reports job rows show "Parts $X (Us/Partner) · Card fee $Y (who)" under the completion date. Data from `GET /reports/partner/:id` (see reports.md "102 group C").


## 2026-12-16 David's split rule (staging: backend 455bb3b, web ab313c5, Android c6aacd4)
- Partner split: card fee off first, then parts, then %; the side that collected the payment gets the card fee back, each side gets its own parts back. Stored fee_sender / fee_receiver. JOB-00035 not recomputed (David).

## 2026-12-16 David: deduct parts / card fees switches, who has them
- Partners have no deduct switch: partnerSplit always takes card fee, then parts, off the top before the %. See payroll.md.

## 2026-12-23 David: closed-job pay fix (staging only)
- **Take back** a job from a partner (sending company, both apps, partner closing card). Before both sides approve: at once. After: the partner approves it. The partner is notified both ways. The split comes off both accounts; money the partner already collected (or an approved closing) is kept in `partner_takebacks` and shown as owed on the partner report.
- Sending a job to a partner takes our tech off it (and their pay; paid = "Job moved to PARTNER (partner)" line).

## 2026-12-24: partner report "Taken back" list (both apps)
- My Network > partner > Partner Reports (Android) and Reports > Partners > View Report (web) list the jobs taken back between the two companies: "JOB-x · title · taken back by you|your partner · they owe you $X | you owe them $X | nothing owed", and a total line. Kept out of the headline balance; lists every take back, not just the dates picked; not in the sent report or PDF. Source: `taken_back[]`, `taken_back_owed` on GET /reports/partner/:id. See reports.md.
