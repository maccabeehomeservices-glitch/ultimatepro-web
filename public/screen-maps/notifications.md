# Screen Map, Notifications (settings sub-page)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.
> **Scope:** the **Settings sub-page** at `/settings/notifications` (notification *preferences*), NOT the in-app notification *feed* (`NotificationsPage` at `/notifications`, a separate screen).

## CURRENT (2026-12-16, QA#146 / QA#147). Everything below this section is history.
- **Web** `/settings/notifications` (Notifications.jsx): card "Notifications on this device" (PushOnThisDevice.jsx), then a grid per group (Messages, Jobs, Partners, Money): one row per alert type, Push / Email / Text checkboxes. Each tick saves at once: `PUT /settings/notifications {channels:{type:{channel:bool}}}`; the reply reloads the grid. Text boxes are disabled (unless already on) when the person has no mobile number; a text choice without a phone is refused 400 "Add a mobile number to your profile to get notifications by text."
- **Android** More > Notifications > "Notification settings" opens NotificationChannelsDialog (AlertDialog) with the same grid from the same API. The five old push switches are gone; after a Push change the phone's local push filter (NotificationPreferences) is re-synced. A fixed line shows "Saved" or the error.
- **Remind the tech before each job (2026-12-18 (3), moved here from Online Booking)**: card at the top for people with Team and settings full: chips Off / 15 min / 30 min / 1 hour / 2 hours, one tap saves (`PUT /settings/tech-reminder {tech_reminder_minutes}`, 400 for other values; `GET /settings/tech-reminder` loads it). One time for the whole company (booking_settings.tech_reminder_minutes). Web: top of /settings/notifications (testid tech-reminder-card). Android: same card in the Notification settings dialog (testTag tech-reminder-card).
- **Types** (backend utils/notify-events.js): customer_text, voicemail, missed_call, new_jobs, job_assigned, job_status, job_offer, job_reminder (Upcoming job reminder, 2026-12-18: inherits the person's job_assigned choice until they set it), job_offer_result, lead_in, new_bookings, partner_jobs, estimate_signed, payment_received, refund. Defaults: push on, email off, text off. Each person sets their own (req.userId only).
- **Server**: `GET /settings/notifications` returns old keys + `types`, `channels`, `has_phone`, `has_email`, `stored`. Sending goes through notifyPerson / notifyOffice: in-app row always, then push (Firebase Admin, Android + web tokens), email (to the person's email), text (from the company's own number).
- **Device card (web, QA#146)**: states: on/off switch; "not set up yet" when the build has no Firebase web keys (VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID, VITE_FIREBASE_VAPID_KEY); blocked help (browser or iPhone Settings); iPhone/iPad in Safari shows the Add to Home Screen steps. On: asks browser permission, gets a token via /firebase-messaging-sw.js, saves it with `POST /notifications/fcm-token` (device_info "web: ..."); off: `DELETE /notifications/fcm-token`. Push click opens the job or the thread (`/phone/thread/:id`; customer texts open the thread).
- **Open app (web, QA#145)**: when the unread count goes up, an on-screen message shows the newest alert; the tab title shows the count "(N)" and the app icon badge is set where supported. The count refreshes every 30s and on tab focus.
- **tested (2026-12-16, staging)**: web 390px and 1280px: 42 boxes, Email on New voicemail ticked, survived reload, unticked, back to off; device card shows "not set up yet" (no keys on staging). Android emulator + Fold7 size: grid shows, Email on New voicemail ticked then unticked, server matched both times. Real web push not tested (needs the Firebase web keys).

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `notifications` |
| `display_name` | Notifications (preferences) |
| `surfaces` | web (sub-page); android (inline on Settings landing, no sub-page) |
| `route_android` | none, Android shows these toggles inline on the "More"/Settings landing (device-local `NotificationPreferences`); there is no dedicated Android screen |
| `route_web` | `/settings/notifications` → `Notifications` (Notifications.jsx, 81 lines) |
| `manages_table` | **none**, web persists to `localStorage` (`up_notification_prefs`); Android persists to local `NotificationPreferences`. No server table. |
| `primary_actors` | owner, admin, office |
| `purpose` | Toggle which app notifications you want: New Jobs, Job Status Updates, Partner Jobs, New Bookings, Estimate Signed. **Entirely device-local on both surfaces, nothing is server-synced, and on web nothing actually reads the saved value.** |
| `last_verified` | 2026-12-04 · re-verified vs staging code (QA pass). Preferences still device-local on both, B endpoints still stubs (QA#118, settings.js:233-255). Feed differences (QA#114) recorded as a cross-reference row, since the feed is a separate screen with no Atlas page. Prior: 2026-05-31 · Stage-1 read-only audit · commit: 6147cd1 |

### persistence (the whole story)
- **Web:** the page reads/writes `localStorage['up_notification_prefs']` directly. It **never calls the API**. The footer even says "Preferences are saved on this device."
- **Backend:** `GET /settings/notifications` returns a **hard-coded all-true object** (no table read); `PUT /settings/notifications` **echoes the request body and persists nothing** (no DB write). These are stub endpoints, and the web page doesn't call them.
- **Consumer:** `up_notification_prefs` is referenced **only inside Notifications.jsx** (write + read-on-mount). No other web code reads it, so toggling a preference changes a localStorage value that nothing acts on.

### entry_points
- Web: Settings → "Notifications" (`/settings/notifications`).
- Android: "More"/Settings landing → inline "Notifications" toggles (no navigation to a sub-page).

---

## ACTIONS

---

### `notifications.load-prefs`
- **label:** Load preferences
- **section:** prefs
- **actors:** owner, admin, office
- **purpose:** Show the five toggle states.
- **visibility:** on open.
- **route_chain:**, (reads `localStorage['up_notification_prefs']`; defaults all-true)
- **request_body:** n/a
- **side_effects:** none (local read).
- **end_state:** Five toggles rendered.
- **failure_modes:** falls back to defaults (all true) if localStorage is empty/corrupt.
- **parity:** DIVERGENT, web reads from `localStorage` on a dedicated sub-page; Android reads inline toggle states from its local `NotificationPreferences` on the Settings landing. Same five concepts, different surface + different local store.
- **status:** OK
- **status_note:** Local read works; it just isn't backed by a server.

### `notifications.toggle-pref`
- **label:** Toggle a preference (×5)
- **section:** prefs
- **actors:** owner, admin, office
- **purpose:** Turn New Jobs / Job Status / Partner Jobs / New Bookings / Estimate Signed on or off.
- **visibility:** five switches.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:**, (writes `localStorage['up_notification_prefs']`; shows "Saved"). **No API call.**
- **request_body:** n/a
- **side_effects:** updates the localStorage object only.
- **end_state:** Toggle flipped, "Saved" snackbar.
- **failure_modes:** the saved value **gates nothing**, no other code reads `up_notification_prefs`, and it's never sent to the server, so it cannot affect server-pushed (FCM) notifications.
- **parity:** DIVERGENT, web writes `up_notification_prefs` (localStorage); Android writes its local `NotificationPreferences`. Neither is server-synced; the web value has no consumer at all.
- **status:** PARTIAL
- **status_note:** The toggle saves locally (so it "works" mechanically) but achieves nothing functional, write-only preference, no server effect, no client consumer on web.
- **qa_2026-12-04:** QA#118 OPEN: unchanged. Web still writes only `localStorage['up_notification_prefs']` (settings/Notifications.jsx:28,43) and nothing else reads it; Android keeps its device-local `NotificationPreferences`. Std: a real B store, then both clients.

### `notifications.server-endpoints`
- **label:** Backend notif-prefs endpoints (stub)
- **section:** backend
- **actors:**, (system)
- **purpose:** Nominal server API for notification preferences.
- **visibility:** not user-facing.
- **route_chain:** `GET /settings/notifications` (returns hard-coded all-true), `PUT /settings/notifications` (echoes body, no write)
- **request_body:** PUT `{new_jobs, job_status, partner_jobs, new_bookings, estimate_signed}` → echoed back unchanged
- **side_effects:** **none**, no table, no persistence.
- **end_state:** A response that looks like settings but stores nothing.
- **failure_modes:** any client relying on these to persist would silently lose data (GET always returns all-true regardless of input).
- **parity:** dead, the web page never calls them; Android uses device-local `NotificationPreferences`. No audited client uses these routes, and they don't persist.
- **status:** DEAD
- **status_note:** Stub endpoints (no table). UNVERIFIED whether any unaudited caller hits them, but neither this web page nor the Android landing does.
- **qa_2026-12-04:** QA#118 OPEN: still stubs. `GET /settings/notifications` returns a constant all-true object and `PUT` echoes the body (settings.js:233-255).

### `notifications.back`
- **label:** Back
- **section:** nav
- **actors:** owner, admin, office
- **purpose:** Return to Settings.
- **visibility:** top-left.
- **route_chain:** web `navigate('/settings')`; Android, n/a (inline, no sub-page)
- **request_body:** n/a
- **side_effects:** none.
- **end_state:** Settings landing.
- **failure_modes:** none.
- **parity:** WEB-ONLY (as a back action), Android has no sub-page to back out of.
- **status:** OK
- **status_note:** n/a
### `notifications.qa114-feed-parity`
- **label:** Notification feed differences (QA#114, cross-reference)
- **section:** feed (separate screen)
- **actors:** owner, admin, office, technician
- **purpose:** Record QA#114. It is about the in-app feed (`/notifications`, `NotificationsPage`), which has no Atlas page; it is listed here so it is not lost.
- **visibility:** feed screen on both apps.
- **route_chain:** `GET /notifications`, `PUT .../read`, `DELETE /notifications/:id` (web only)
- **side_effects:** mark read / delete.
- **end_state:** platforms behave differently.
- **failure_modes:** (a) web has a per-item delete (Notifications.jsx:70-76), Android has none. (b) Android opens customer links (NotificationsScreen.kt:211); web `entityLink` handles only job/invoice/estimate (Notifications.jsx:22-28). (c) Android cards with no link are not clickable (NotificationsScreen.kt:230,239), so they can't be marked read one by one; web marks any tapped item read (:60-68). (d) "W clock in/out has no confirm" lives on the web Dashboard (Dashboard.jsx:221), not on this page.
- **parity:** DIVERGENT.
- **status:** PARTIAL
- **status_note:** QA#114 OPEN (2026-12-04).

---

## SCREEN-LEVEL DRIFT FLAGS

- **Fully device-local; nothing is server-synced.** Web saves to `localStorage['up_notification_prefs']`; Android saves to local `NotificationPreferences`. Switching devices or reinstalling loses the settings, and the server has no record of them.
- **The web toggles are inert.** `up_notification_prefs` is read **only** by the page that writes it (to re-render its own switches). No other web code consults it, and it's never sent to the server, so toggling "New Jobs" off does **not** stop New-Job notifications. It's effectively a placeholder UI.
- **The backend endpoints are no-op stubs.** `GET /settings/notifications` returns a constant all-true object; `PUT` echoes the body without writing. There is no `notification_preferences` table. Any future client that trusts these will silently lose its settings.
- **Surface mismatch (matches the Batch-D finding).** Web has a dedicated sub-page; Android has no sub-page and instead shows the same five toggles inline on the Settings landing. Both are device-local.
- **Five keys, consistent labels:** `new_jobs` (New Jobs), `job_status` (Job Status Updates), `partner_jobs` (Partner Jobs), `new_bookings` (New Bookings), `estimate_signed` (Estimate Signed), the same set the Android landing toggles use.
- **QA pass 2026-12-04:** QA#118 confirmed still true: preferences are device-only on both apps and the B endpoints are stubs (settings.js:233-255).
- **QA pass 2026-12-04:** QA#114 (feed differences) recorded here as `notifications.qa114-feed-parity`; the feed at `/notifications` has no Atlas page of its own.

## 2026-12-11 batch (G7)
- **QA#118 FIXED:** preferences stored per user on the server (users.notification_prefs, migration 0049); GET/PUT /settings/notifications are real (missing keys = on; PUT changes only keys sent). Web loads/saves there (localStorage only a cache); Android pulls them into its local store on Settings open (the push service filters with it) and saves each switch to the server. VERIFIED: Partner Jobs off by API showed off on Android; switching it on from Android saved true on the server.
- **QA#114 FIXED:** Android feed has a delete per item (DELETE /notifications/:id, VERIFIED: top item JOB-00028 removed) and every card is tappable so no-link items can be marked read; web opens customer links; web Dashboard clock-out asks "Clock out now?" like Android.

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- Without "All job alerts" a person gets company alerts (new job, status, estimate signed, booking, partner job) only for jobs assigned to him. Applied when the alert is created (`notifyCompany`) and when the list / unread count is read (older rows too). Delete removes only his own rows.

## 2026-12-24: alerts for a person in several companies (staging, both apps)
- Alerts come from **all** of the person's companies, whichever is open. Each names the company and shows its logo (or initials).
- Tapping opens the job **in the right company**, with "Switched to X". Unsaved work: asks first (Stay here / Open it). Signed out: after sign-in the job opens, in its company. No longer in that company: nothing of it opens.
- **Job offer alert: Accept and Decline on the alert** (`POST /api/offer-answer/<token>`), without opening the app or switching company.
- **Android:** several alerts fold per company; tapping the folded line opens that company. Offers are not folded, so their buttons stay visible.
- Signing out stops the alerts on that device and clears the ones still showing, so the next person does not see them.
- **Text replies:** "yes" or "ACCEPT 1234" counts only for the company whose number was texted.
- **After a password reset** a device gets alerts only from the companies that are open on it; the others start again after the phone code (`team-members.confirm-person`).

## 2026-12-24: follow-up reminder (David), staging only
- Same alert type and channels as the upcoming job reminder (`job_reminder`), headline "Follow-up: Job N". Uses the company's "Remind the tech" time; when that is Off it goes out at the follow-up time itself. Technician only, never the customer. Details: job-detail.md, 2026-12-24.
