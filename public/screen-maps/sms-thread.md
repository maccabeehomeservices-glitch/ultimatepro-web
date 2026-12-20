# Screen Map, SMS Conversation Thread

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `sms-thread` |
| `display_name` | SMS Conversation Thread |
| `surfaces` | android, web |
| `route_android` | `SmsThreadScreen(conversationId)` (PhoneScreens.kt:691), reached from the Messages tab |
| `route_web` | `/phone/thread/:id` → `SmsThread` (SmsThread.jsx, 92 lines). **Also** registered at `/phone/sms/:id` (App.jsx:111) — both work (alias param fixed 2026-06-07). |
| `primary_actors` | office (CSR), owner |
| `purpose` | A one-to-one SMS thread with a customer: read the message history, send a reply via Twilio, and clear the unread badge. Reached by tapping a conversation row in the Phone → Messages list. |
| `last_verified` | 2026-12-04 · re-verified vs staging code (QA pass). Header name is FIXED on web only: Android still shows 'Messages' (QA#80, read from code on disk, not on a device). Android message times are UTC (QA#79). Opening a thread marks it read on GET and neither app refreshes unread badges (QA#83). Alias route now App.jsx:115. Prior: 2026-06-07 · SMS thread fixes: **alias param** `/phone/sms/:conversationId` → `:id` (matches the component, was → `undefined` 404); **header name** — `GET /sms/conversations/:id/messages` now envelopes `{ conversation: {customer_name, phone_number}, messages }` so the header shows the contact name (web was forward-compatible; Android parser unwraps `.messages`, keeps its cached-name fallback). Embedded `/sms/job/:id` + `/sms/customer/:id` left as bare arrays (their callers handle it). Prior: 2026-05-31 Stage-1 audit, 6147cd1. |

### load_sequence
Both surfaces: `GET /sms/conversations/:id/messages` with the `conversation_id` taken from the route/selection, **not** re-derived, so this screen avoids the bare-array `conversation_id`-is-null bug that breaks send on the Job-Detail and Customer-Detail message tabs. The backend returns a **bare array** of messages (`res.json(messages)`) and, as a side effect, sets `unread_count = 0` on the conversation. _(2026-12-04: out of date. Since 2026-06-07 it returns `{ conversation, messages }` (sms.js:144-172); the unread reset is unchanged.)_

### entry_points
- Web: Phone → Messages tab, conversation row → `navigate('/phone/thread/' + id)` (Phone.jsx:67).
- Android: PhoneScreen Messages tab → conversation row → `SmsThreadScreen(conversationId)`.

---

## ACTIONS

---

### `sms-thread.load-messages`
- **label:** Load thread messages
- **section:** thread
- **actors:** office, owner
- **purpose:** Read the full message history for one conversation.
- **visibility:** on screen open.
- **precondition:** a valid `conversation_id` from the conversations list.
- **confirm:** n/a
- **route_chain:** `GET /sms/conversations/:id/messages` (returns a bare array, ordered `created_at ASC`)
- **request_body:** n/a
- **side_effects:** read; server marks the conversation read (see `mark-read`).
- **end_state:** Bubbles rendered (outbound right / inbound left); auto-scrolled to newest.
- **failure_modes:** 404 if the conversation isn't found / not in the company.
- **parity:** MATCH, web `useGet('/sms/conversations/'+id+'/messages')`; Android `repo.getConversationMessages(id)`. Same endpoint, same bare-array shape.
- **status:** PARTIAL
- **status_note:** The id comes from the route param (web) or the tapped list row (Android), this screen is the one place SMS send is wired correctly, because the conversation_id is real here.
- **qa_2026-12-04:** Shape is now `{ conversation, messages }` (sms.js:169-172), not a bare array; web reads `data.messages` (SmsThread.jsx:19), Android unwraps `.messages` (CrmRepository.kt:1234-1238). QA#79 OPEN: Android prints `msg.createdAt.take(16).replace('T',' ')` (PhoneScreens.kt:830), the raw UTC timestamp. Web formats local time (SmsThread.jsx:38-41). Std: W.

### `sms-thread.send`
- **label:** Send reply
- **section:** thread
- **actors:** office, owner
- **purpose:** Send an outbound SMS to the customer.
- **visibility:** bottom input + send button; disabled while empty or sending.
- **precondition:** non-blank body.
- **confirm:** n/a
- **route_chain:** `POST /sms/conversations/:id/send` → Twilio `sendSMS(toNumber, message)` → insert outbound row → `UPDATE last_message_at`; client then refetches/append.
- **request_body:** `{ message }`, web `mutate('post', …, { message: body })`; Android `mapOf("message" to message)`.
- **side_effects:** sends a real SMS; inserts an `sms_messages` row (`direction:'outbound'`, `status:'delivered'`).
- **end_state:** Input cleared, new bubble appears after refetch.
- **failure_modes:** 400 if message blank; 404 if conversation not found; Twilio error → 500 ("Failed to send message").
- **parity:** MATCH, identical endpoint and body key on both surfaces.
- **status:** OK
- **status_note:** Body key `message` matches the backend (`const { message } = req.body`) on both surfaces.
- **qa_2026-12-04:** spot-check: still OK, body `{ message }` on both. Note: B gates send with `requirePermission('jobs','full')` (sms.js:180), so a CSR without jobs:full can't reply. Not a QA item; flagged for the lead.

### `sms-thread.composer-layout-mic` (David's 105)
- **label:** message box + mic (Speak your message) + send
- **visibility:** both apps.
- **what changed (2026-12-15, staging):** Android: the box sat under the phone's navigation buttons and the keyboard covered it; the bottom bar now pads for the navigation bar and the keyboard (rides up with it). Web on a phone: the thread was a full screen tall inside the layout, so the box was under the bottom menu; it now fits between the top bar and the bottom menu and follows the visible area when the keyboard opens; input text 16px (no iOS zoom). Mic = device speech to text (same MicButton as item 80), words added to the box, nothing sent until Send.
- **tested:** Android emulator +15550001111 thread: box above the nav bar, above the keyboard when typing, mic shown. Web 390x844: box ends at 776px, bottom menu starts at 788px, mic shown; smaller visible area (390x480) keeps the box on screen. Real phone keyboard on web not tested (headless browser has none). Nothing was sent.

### `common.mic-listening-bar` (David's 106)
- **label:** "Listening, tap to stop" (small bar above the mic)
- **visibility:** both apps, every mic button: notes (80), Speak Job (Dashboard, New Job), voice estimate/invoice items, this message box (105).
- **what changed (2026-12-15, staging):** Android no longer opens Google's big speech screen with the Google logo. The mic listens in the background (Android SpeechRecognizer, still the phone's own free speech service) and shows our own small bar: red dot that grows with the voice, the words heard so far, brass border, max 280dp wide, just above the mic (below it if no room). The mic icon turns into a stop square. Tap the bar or the mic to stop; the words land in the field as before. First use asks for the microphone (Android's normal permission prompt). No speech heard: toast "Didn't catch that". Web: same small bar (it never had a Google screen) with the words so far.
- **tested:** Android emulator: Speak Job (permission prompt, then bar, no Google screen), tap bar stops (speech service got stop), SMS thread +15550001111 bar above the mic. The emulator has no microphone, so words landing was not tested on Android. Web 390px with a stand-in speech engine: bar above the mic with the words so far, tap bar stops, words land in the message box. Nothing sent. Android 5bb191c, web 430b2cd.

### `sms-thread.mark-read`
- **label:** Mark conversation read
- **section:** thread
- **actors:** office, owner
- **purpose:** Clear the unread badge when the thread is opened.
- **visibility:** automatic (server side-effect of loading messages).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** side effect of `GET /sms/conversations/:id/messages` → `UPDATE sms_conversations SET unread_count = 0`
- **request_body:** n/a
- **side_effects:** zeroes `unread_count` for the conversation.
- **end_state:** Conversation shows as read in the list on next load.
- **failure_modes:** none beyond the load itself.
- **parity:** MATCH, server-side; both surfaces trigger it by loading the thread.
- **status:** PARTIAL
- **status_note:** n/a
- **qa_2026-12-04:** QA#83 OPEN: the read reset is a side effect of the GET (sms.js:160-163), so any fetch (prefetch, refetch after send) marks the thread read; Badge refresh, re-checked: Android loads the Messages list only when the tab is selected (`LaunchedEffect(tab)`, PhoneScreens.kt:203-206), so after Back the thread's unread count stays stale. Web's Phone list re-fetches when it mounts (Phone.jsx:18-20), so it does refresh on return; the QA claim holds for Android, not for web on return. Fix in B: a separate mark-read call.

### `sms-thread.autoscroll`
- **label:** Auto-scroll to newest
- **section:** thread
- **actors:** office, owner
- **purpose:** Keep the latest message in view on load and after sending.
- **visibility:** automatic.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:**, (UI only)
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** List pinned to the last bubble.
- **failure_modes:** none.
- **parity:** MATCH, web `bottomRef.scrollIntoView` on `messages.length`; Android `animateScrollToItem(lastIndex)` on `threadMessages.size`.
- **status:** OK
- **status_note:** n/a
### `sms-thread.header-name`
- **label:** Header (who you're texting)
- **section:** thread
- **actors:** office, owner
- **purpose:** Show the customer name / phone number at the top of the thread.
- **visibility:** top bar.
- **precondition:** the conversation object must be known.
- **confirm:** n/a
- **route_chain:**, (derived from already-loaded data, not a dedicated fetch)
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** Name + phone, or a generic fallback.
- **failure_modes:** falls back to a placeholder when the conversation object is absent.
- **parity:** MATCH _(fixed 2026-06-07)_ — `GET /sms/conversations/:id/messages` now returns `{ conversation: {customer_name, phone_number, …}, messages }`. Web reads `data.conversation.customer_name` (it was already forward-compatible) → header shows the name. Android unwraps `.messages` and still shows the name from its cached conversation list. Pre-fix: the endpoint returned a bare array, so web always fell back to "Conversation".
- **status:** PARTIAL
- **status_note:** Backend now envelopes the conversation with the messages; no client-side workaround needed.
- **qa_2026-12-04:** QA#80 OPEN on Android, so this is PARTLY FIXED, not fixed. Web: FIXED (B envelope sms.js:169-172, web header SmsThread.jsx:51). Android: still shows 'Messages'. The thread is its own nav destination (Navigation.kt:687-690) with its own `hiltViewModel()` (PhoneScreens.kt:688), whose `init` only loads calls, second-chance and numbers (PhoneScreens.kt:58-76), never conversations. So `loadThread` finds no cached conversation (:145-146) and the header falls back to 'Messages' (:704). The repo also drops the response's `conversation` (CrmRepository.kt:1234-1238), so the 2026-06-07 'cached-name fallback' does not work. Read from code on disk, not checked on a device. Fix: use `r.data.conversation` in the repo/VM. Std: W.

### `sms-thread.back`
- **label:** Back
- **section:** nav
- **actors:** office, owner
- **purpose:** Return to the conversation list.
- **visibility:** top-left arrow.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:**, (web `navigate(-1)`; Android `onBack`)
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** Back at Phone → Messages.
- **failure_modes:** none.
- **parity:** MATCH.
- **status:** OK
- **status_note:** n/a
### `sms-thread.open-via-sms-alias`
- **label:** Open via /phone/sms/:conversationId (web alias route)
- **section:** nav
- **actors:** office, owner
- **purpose:** Alternate URL that is also wired to this screen.
- **visibility:** web only; reachable by direct URL.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `/phone/sms/:id` → `SmsThread` (reads `useParams().id`) → `GET /sms/conversations/:id/messages`
- **request_body:** n/a
- **side_effects:** loads the thread.
- **end_state:** Thread loads.
- **failure_modes:** none _(fixed 2026-06-07)_ — the alias param was renamed `:conversationId` → `:id` to match the component + the canonical route. Pre-fix it fetched `/conversations/undefined/messages` (404).
- **parity:** MATCH _(both alias + canonical `/phone/thread/:id` work)_.
- **status:** OK _(FIXED 2026-06-07)_
- **status_note:** Dead alias. Fix = read `useParams().id ?? useParams().conversationId`, or change the route to `:id`. Nothing in the app links to this alias today, so it's latent.
- **qa_2026-12-04:** spot-check: still OK, route is now App.jsx:115 `/phone/sms/:id`. The status_note above ('Dead alias...') is pre-fix history.

---

## SCREEN-LEVEL DRIFT FLAGS

- **Web header never shows the contact name.** `SmsThread` expects `data.conversation`, but `/sms/conversations/:id/messages` returns a **bare array**, so the header always falls back to "Conversation". Android sidesteps this by pulling the conversation from the already-loaded list. Fix: have the endpoint return `{ conversation, messages }`, or have the web page look the conversation up from its own list.
- **Broken alias route `/phone/sms/:conversationId`** (App.jsx:111): the param is `conversationId` but the component reads `useParams().id` → `undefined` → `GET /sms/conversations/undefined/messages` 404. The live path `/phone/thread/:id` works. Latent (nothing links to it).
- **This is the correct SMS-send surface.** Unlike the Job-Detail / Customer-Detail message tabs (which read bare-array endpoints where `conversation_id` is never populated, breaking their inline send), the dedicated thread carries a real `conversation_id`, so `POST /sms/conversations/:id/send` succeeds here.
- **UNVERIFIED:** Twilio delivery status callbacks (the insert hard-codes `status:'delivered'`); whether inbound messages arrive via webhook into the same `sms_messages` table (not audited this pass).
- **QA pass 2026-12-04:** the first two flags above (web header, alias route) are history: both fixed 2026-06-07 on web. But the Android header is still 'Messages' (QA#80): fresh view model with no conversation list, and the repo drops the envelope's `conversation`. The page's 'MATCH / FIXED' claim was too broad.
- **QA pass 2026-12-04:** Android message times are raw UTC (QA#79, PhoneScreens.kt:830). Mark-read on GET; Android unread count stale after Back (QA#83).
- **QA pass 2026-12-04:** send is gated `jobs:full` in B (sms.js:180); not a QA item, worth a look for CSR roles.

## 2026-12-11 batch
- **QA#79 FIXED (Android):** stored timestamps are shown in the phone's zone (util formatLocalInstant) instead of raw UTC slices: call log, Second Chance call date, SMS thread times, customer Jobs tab (job zone), History tab (job zone), timesheet clock in/out, network since/completed, payroll bonus date, restock request dates, estimate/invoice signed, deposit collected/paid. VERIFIED: Android call log shows local times (Aug 14, 11:28 PM).

## 2026-12-11 batch (G5)
- **QA#80 FIXED (Android):** the thread header comes from the thread response (GET /sms/conversations/:id/messages returns { conversation, messages }), so it shows the contact instead of "Messages". VERIFIED (+19125550123).
- **QA#83 FIXED (Android):** the Messages list reloads on resume, so the unread badge clears after Back (web re-fetches on mount). Mark-read stays a side effect of GET on the server (both apps rely on it).

## 2026-12-15 mic keeps listening through pauses (David's notes mic)
- `common.mic-listening-bar`: the mic no longer stops when he pauses. It keeps listening until the bar is tapped; everything said goes in as ONE entry (newest-on-top order in notes is unchanged, but his whole recording is one block, so a pause can't split a sentence).
- **Android** AutoSave.kt MicButton: restarts the recognizer on end-of-speech / no-match while the bar is up (up to 8 quiet restarts), sends all text once on stop. Speak Job and voice lines stream each sentence (`continuous = true`). b383749, 98868c4.
- **Web** MicButton.jsx: `continuous = true`, restarts on end while the bar is up, one entry on stop (4a7d2b1).
- **tested:** Android emulator (no mic audio): silent Speak Job restarted 6 times in 25s with the bar up, stop ended it. Web stand-in engine with 3 pauses: one entry in order, above the old note. Real-phone check still needed: Android restart beeps, Chrome on phone duplicate words.

## 2026-12-16 QA#145 / QA#143 (customer replies)
- One inbound handler (backend utils/sms-inbound.js) for both Twilio URLs (/api/phone/sms-inbound, used by production, and /api/sms/incoming): company by the number texted; customer by the last 10 digits of phone or phone2; the reply is linked to the customer's latest job (any status but deleted); saved to the thread; socket new_sms; office alert "customer_text" (in-app row + each person's push / email / text choice); lead intake for job-source leads.
- Reply send (`POST /sms/conversations/:id/send`): from the company's own number; optional job_id tags the text to a job. Android thread: a failed send now shows the reason (toast) instead of doing nothing.
- tested: mocked contract tests (sms_inbound_one_handler, 4). No live inbound posted (rule: no fake webhooks).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- A thread opens only if it has messages on one of his jobs (404 otherwise) unless he has "All messages".

## 2026-12-17 failed texts (David, TEST job on prod) - staging
- A text that could not be sent (Twilio refused the number, or the company has no texting number) is now saved to the job and the thread with status failed, and the bubble says Not sent (web JobDetail Messages + SmsThread, Android SmsBubble). Before, only sent texts were saved, so Dispatch/Arrived to a fake number left nothing.
- Dispatch/Arrived already told the tech "Customer was not texted" in that case (never "Customer notified").

## STOP list per company (2026-12-20, staging)
- A company that texts through its own registration (its own Twilio subaccount) cannot text a customer whose newest consent record with that company is a STOP. The send fails before Twilio with 400 `OPTED_OUT`: "This customer replied STOP to your texts. They get no texts until they reply START." The text shows on Messages marked failed. A START reply lifts it. Other companies and companies without their own registration (Seaside included) send exactly as before.
