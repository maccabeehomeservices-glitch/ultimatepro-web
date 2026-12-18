# Screen Map, Phone / SMS Hub

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `phone` |
| `display_name` | Phone / SMS Hub |
| `surfaces` | android, web |
| `route_android` | `phone` → `PhoneScreen`; `phone/second-chance` → `SecondChanceScreen`; `phone/queue` → `LiveQueueScreen` (PhoneScreens.kt) |
| `route_web` | `/phone` → `Phone` (Phone.jsx); `/phone/second-chance` → `SecondChance` (pages/phone/SecondChance.jsx); `/phone/queue` → `LiveQueue` (pages/phone/LiveQueue.jsx). The two sub-routes need App.jsx registration (pending, 2026-12-05). |
| `primary_actors` | office (CSR), owner |
| `purpose` | The call/SMS command center. Both surfaces are a 4-tab hub (web since 2026-12-05, in code, not deployed) (Call Log with click-to-call / Messages / CSR Stats / Numbers) plus two dedicated screens, Second-Chance lead recovery and the Live Queue. |
| `last_verified` | 2026-12-05 · web parity build in code (not committed or deployed): CSR Stats, Numbers, Second Chance, Live Queue, call-log rows; QA#81 and QA#82 fixed on web. Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#14 (tested on web), QA#17 (not tested on Android yet (emulator sign-in pending)). Prior: 2026-12-04 · re-verified vs staging code (QA pass). W conversation list shows 'Unknown' for unlinked numbers and time with no date (QA#82, QA#14); W call log reads wrong fields (QA#81); A call dates are UTC (QA#79); A CSR Stats all 0 and initials wrong (QA#76, QA#17); A Second Chance broken (QA#77). Prior: 2026-05-31 · Stage-1 read-only audit · commit: 6147cd1 |

### web_parity_update_2026-12-05 (in code, not committed or deployed)
Web Phone now mirrors Android: tabs Call Log (default) / Messages / CSR Stats / Numbers; header Live Queue + Refresh (framed buttons); Second Chance banner. Calls read `cust_first`/`cust_last`/`from_number`/`type`/`duration_sec`/`source_tag`/`disposition` with a framed Call back (tel:) button (fixes QA#81 on web). Messages fall back to `customer_phone` (fixes QA#82 on web). CSR Stats coerces string counts (QA#76 does not affect web) and shows "Managers only" on 403. Second Chance reads the real server stats (`new_count`/`called_count`/`booked_count`/`lost_count`) and fetches `?status=` per tab, so web does NOT carry Android's QA#77 bugs. Second Chance SMS has a confirm modal (Android sends with no confirm). API calls live in `src/lib/api-phone-extra.js`. Also built but NOT mounted (Android has no entry point): `pages/phone/SendSmsModal.jsx` (`POST /phone/sms/send`) and `pages/phone/CallSecureModal.jsx` (`POST /phone/mask`), both confirm-gated.

### load_sequence
**Web (2026-12-05):** on load `GET /phone/calls`, `GET /phone/second-chance?status=new` (banner) and `GET /phone/numbers`; Messages tab `GET /sms/conversations` (auto-refresh 60 s); CSR Stats tab `GET /phone/csr-stats` each time it opens. **Android:** Call-Log `GET /phone/calls`; Messages `GET /sms/conversations`; CSR Stats `GET /phone/csr-stats`; Numbers `GET /phone/numbers`; the Second-Chance banner reads `GET /phone/second-chance`.

### entry_points
- Both: bottom-nav "Phone" tab. Dashboard 2nd-chance banner + Missed-Calls / 2nd-Chance KPI tiles navigate here.

---

## ACTIONS

---

### `phone.conversations-list`
- **label:** Messages (SMS conversations)
- **section:** hub
- **actors:** office, owner
- **purpose:** List SMS conversations and open a thread.
- **visibility:** web Messages tab; Android Messages tab.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /sms/conversations` → row navigates to the thread (`/phone/thread/:id` web; `SmsThreadScreen` Android)
- **request_body:** n/a
- **side_effects:** read-only (returns conversations with `last_message`, `unread_count`).
- **end_state:** Conversation list / thread.
- **failure_modes:** none.
- **parity:** MATCH, both list conversations and open a thread. (Web auto-refreshes every 60 s.)
- **status:** PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#14 fixed in code 2026-12-04 (not yet deployed): web Phone lists show date and time; tested on web. `/sms/conversations` rows carry the real `conversation_id` (unlike the bare-array job/customer message endpoints).
- **qa_2026-12-04:** QA#82 FIXED ON WEB 2026-12-05 (in code; web now falls back to `customer_phone`). Was: web shows `conv.customer_name || conv.phone_number || 'Unknown'` (Phone.jsx:75). B `/sms/conversations` sends `customer_phone`, not `phone_number`, and `customer_name` is NULL when no customer is linked (sms.js:123-136), so unlinked numbers show 'Unknown'. Android uses `customerPhone`. Std: A. QA#14 OPEN: web prints only `h:mm a` (Phone.jsx:35-38,76), no date, so older threads look like today. QA#83 (badges not refreshed after a thread is read) is on sms-thread.mark-read.

### `phone.call-log`
- **label:** Calls / Call Log
- **section:** hub
- **actors:** office, owner
- **purpose:** Review inbound/outbound call history.
- **visibility:** web Call Log tab (default since 2026-12-05); Android Call-Log tab (default).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /phone/calls` (Android call rows add a tel: dial intent on "Call back")
- **request_body:** n/a
- **side_effects:** read-only; Android call-back opens the dialer (no server call).
- **end_state:** Call log; Android can dial back.
- **failure_modes:** none.
- **parity:** MATCH (2026-12-05 in code): web rows now show source tag, duration, disposition and a Call back (tel:) button.
- **status:** OK (web, 2026-12-05 in code); Android QA#79 UTC dates still open
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#14 fixed in code 2026-12-04 (not yet deployed): web Phone lists show date and time; tested on web. n/a
- **qa_2026-12-04:** QA#81 FIXED ON WEB 2026-12-05 (in code; rows read `cust_first`/`cust_last`/`from_number`/`type`/`duration_sec`). Was: web reads `call.customer_name || call.from || call.to`, `call.direction`, `call.duration` (Phone.jsx:102-107). B `/phone/calls` sends `cl.*` plus `cust_first`/`cust_last` (phone.js:484-487), not those names, so web rows show 'Unknown · call' with no duration. Std: A. QA#14 OPEN: web shows a time with no date (Phone.jsx:107). QA#79 OPEN: Android prints `created_at.take(10)` (PhoneScreens.kt:306), a UTC date slice. Std: W for time zone.

### `phone.csr-stats`
- **label:** CSR Stats
- **section:** hub
- **actors:** owner, manager
- **purpose:** Per-CSR call + booking-rate stats.
- **visibility:** CSR Stats tab on both. Server is owner/admin/manager only; web shows 'Managers only' on 403, Android spins.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /phone/csr-stats`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Per-CSR cards (calls / booked / booking-rate %).
- **failure_modes:** none.
- **parity:** MATCH (web CSR Stats tab added 2026-12-05, in code, not deployed).
- **status:** BROKEN
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#17 fixed in code 2026-12-04 (not yet deployed): Android CSR initials fixed; not tested on Android yet (emulator sign-in pending). n/a
- **qa_2026-12-04:** QA#76 OPEN: Android reads `total_calls`/`booked_calls`/`missed_calls` with `as? Number` (PhoneScreens.kt:91-95); B sends them as COUNT() bigints, which node-pg returns as strings (phone.js:823-825), so every CSR shows 0 calls. Web has no CSR Stats. QA#17 OPEN: the avatar uses `csr.fullName.take(2)` (PhoneScreens.kt:337), the first two letters of the first name, not first+last initials.

### `phone.numbers`
- **label:** Numbers (company VoIP lines)
- **section:** hub
- **actors:** owner
- **purpose:** List configured phone numbers + source tags.
- **visibility:** Numbers tab on both.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /phone/numbers`
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** Number list (active/inactive + source tag).
- **failure_modes:** none.
- **parity:** MATCH (web Numbers tab added 2026-12-05, in code, not deployed).
- **status:** OK
- **status_note:** n/a
### `phone.second-chance`
- **label:** Second-Chance Leads (banner → screen)
- **section:** lead-recovery
- **actors:** office, owner
- **purpose:** Recover unbooked/missed callers: call back, book, mark lost, or text.
- **visibility:** Android banner (when `total > 0`) → `SecondChanceScreen`. Web: same banner (shown when total of new+called+booked+lost > 0) → `/phone/second-chance`.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /phone/second-chance` (list + stats) ; per-lead: Call Back → dial + `PUT /phone/second-chance/:id` (status `called_back`), Book → `PUT … {status:'booked'}`, Lost → `PUT … {status:'lost'}`, Send SMS → `POST /phone/second-chance/:id/sms`
- **request_body:** status update `{ status }`
- **side_effects:** updates `second_chance_leads.status`; the SMS endpoint texts the caller.
- **end_state:** Lead advanced through New → Called → Booked / Lost.
- **failure_modes:** none observed.
- **parity:** MATCH in screen and actions (web `/phone/second-chance` added 2026-12-05, needs App.jsx route). Web divergences: confirm before the SMS; stats/tabs read the real server fields (Android QA#77 still open).
- **status:** BROKEN
- **status_note:** Confirms the earlier batch flag: Second-Chance is Android-only.
- **qa_2026-12-04:** QA#77 OPEN: B `/phone/second-chance` stats are `new_count`/`called_count`/`booked_count`/`lost_count` (phone.js:783-786); Android `SecondChanceStats` expects `total`/`booked`/`called_count`/`recovery_rate_pct` (Models.kt:750-755), so `total` is always 0 and the banner never shows (PhoneScreens.kt:227). `getSecondChanceLeads` defaults to status 'new' (CrmRepository.kt:529), so the Called/Booked/Lost tabs stay empty. QA#79: lead dates print `call_date.take(10)` (PhoneScreens.kt:487, UTC). Web has no Second Chance screen. QA#78 (Dashboard 2nd-Chance tile) is on the dashboard page.

### `phone.live-queue`
- **label:** Live Queue
- **section:** lead-recovery
- **actors:** office, owner
- **purpose:** See live/active calls in real time.
- **visibility:** Android top-bar "Live Queue" icon → `LiveQueueScreen`. Web: header 'Live Queue' button → `/phone/queue`.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /phone/live-queue`
- **request_body:** n/a
- **side_effects:** read-only (live call state from `active_calls`).
- **end_state:** Live call list.
- **failure_modes:** none.
- **parity:** MATCH (web `/phone/queue` added 2026-12-05, needs App.jsx route).
- **status:** OK
- **status_note:** n/a
### `phone.refresh`
- **label:** Refresh
- **section:** nav
- **actors:** office, owner
- **purpose:** Re-pull the active tab.
- **visibility:** always
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** re-issues the active tab's GET
- **request_body:** n/a
- **side_effects:** `read-refresh`
- **end_state:** Fresh data.
- **failure_modes:** none.
- **parity:** MATCH, both have a refresh; web also auto-refreshes conversations every 60 s.
- **status:** OK
- **status_note:** n/a
---

## SCREEN-LEVEL DRIFT FLAGS

- **2026-12-05:** web Phone now has the Android hub: CSR Stats, Numbers, click-to-call on the call log, Second-Chance lead recovery and the Live Queue (in code, not deployed).
- **Second-Chance and Live Queue web routes** `/phone/second-chance` and `/phone/queue` exist as pages but must be registered in App.jsx (pending).
- **No dialer/campaign UI in the hub**, the backend has power-dialer endpoints (`/phone/dialer/campaign`, `/phone/dialer/:id/dial-next`) but neither the web Phone page nor the Android `PhoneScreen` read this pass surfaces a dialer; **UNVERIFIED** whether any unread screen does.
- **UNVERIFIED:** `LiveQueueScreen` internals (coaching/barge actions like `POST /phone/coaching/join`, `POST /phone/mask`); the `second_chance` status enum beyond new/called_back/booked/lost.
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#14 (tested on web), QA#17 (not tested on Android yet (emulator sign-in pending)).
- **QA pass 2026-12-04:** web Phone lists read field names B doesn't send: conversations `phone_number` (QA#82) and calls `customer_name`/`from`/`to`/`duration` (QA#81); both show time without a date (QA#14).
- **QA pass 2026-12-04:** Android-only tabs are wired but read wrong: CSR Stats all 0 (QA#76) with wrong initials (QA#17); Second Chance stats/tabs/banner broken (QA#77); call and lead dates are UTC slices (QA#79).

## 2026-12-11 batch
- **QA#79 FIXED (Android):** stored timestamps are shown in the phone's zone (util formatLocalInstant) instead of raw UTC slices: call log, Second Chance call date, SMS thread times, customer Jobs tab (job zone), History tab (job zone), timesheet clock in/out, network since/completed, payroll bonus date, restock request dates, estimate/invoice signed, deposit collected/paid. VERIFIED: Android call log shows local times (Aug 14, 11:28 PM).

## 2026-12-11 batch (G5)
- **QA#77 FIXED (Android):** SecondChanceStats now reads new_count/called_count/booked_count/lost_count (total, booked and recovery computed, same as web secondChanceSummary); the Second Chance tabs load their own status from GET /phone/second-chance?status= (it returns one status at a time, so Called/Booked/Lost were always empty); banner uses the total like web. Web already has the Second Chance page (/phone/second-chance, Dec 5). Staging has no leads, so only zeros could be checked.
- **QA#76 / QA#17 VERIFIED (Android):** CSR counts parse the string COUNTs (asInt) and avatars show first+last initials (HH, DO, TT). Staging has no calls, so counts are 0 on server and app.
- **QA#81 / QA#82 / QA#14 VERIFIED (web, Dec 5 rebuild):** call log shows name or formatted number, duration and date; messages list falls back to the formatted number and shows dates (formatWhen).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Without "All messages": conversations, threads, customer and job messages show only texts on his own job tickets; Call Log shows his calls and calls from customers of his jobs. CSR Stats, Numbers, Live Queue, Second Chance and the dialer are company-wide: hidden, and the server returns empty lists (or 403 for writes).
- CSR Stats data (`GET /phone/csr-stats`) follows "All messages" too (was managers only, so Billing saw the tab and got a refusal). Backend 9ba6771. Android: the tab shows "No CSR stats yet" instead of spinning when there is nothing (f60c976).
