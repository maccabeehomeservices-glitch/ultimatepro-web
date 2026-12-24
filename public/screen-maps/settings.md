# Screen Map, Settings (landing)

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.
> **Scope:** the Settings **landing page only**, each row is mapped as a navigation action to its sub-page. The sub-pages themselves are *not* mapped here (they are the 11 still-pending screens in the index).

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `settings` |
| `display_name` | Settings (landing) |
| `surfaces` | android, web |
| `route_android` | `SettingsScreen` (titled **"More"**, SettingsScreen.kt), also the Android nav hub |
| `route_web` | `/settings` → `Settings` (Settings.jsx, 114 lines) |
| `primary_actors` | owner, office |
| `purpose` | The settings menu: a list of rows that navigate to configuration sub-pages, plus an inline dark-mode toggle and a version stamp. On Android the same screen ("More") doubles as the navigation hub for screens the web app keeps in its bottom nav. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#16 (not tested on Android yet (emulator sign-in pending)). Prior: 2026-12-04 · re-verified vs staging code (QA pass): QA#16 (Android "MY ULTRAPRO ID" typo) on `settings.android-ucm-id`, QA#118 (prefs device-only on both) on `settings.notifications`, both PARTIAL. 12 sub-page routes now (Job Types). Prior: 2026-07-06 · P2.1h/F9: web `/settings` (landing + all `/settings/*` sub-pages) now route-gated by `RequirePermission section=team_settings level=view` — technician/dispatcher/manager (`team_settings:none` by role template) get a clean "Access denied" instead of the admin menu; owner/admin (`full`) reach it. Sidebar + mobile BottomNav hide the Settings item via `can(team_settings,view)`. JUDGMENT: gated the whole area at `team_settings` (its defining section — every actionable control needs `team_settings:full` or `job_sources_commissions:full`) rather than per-endpoint, so nav+routes align with the permission model; the manager→Job-Sources discoverability consequence is flagged for P2.3. Prior: 2026-05-31 · Stage-1 read-only audit · commit: 6147cd1 |

### load_sequence
**Web:** no fetch on load, it's a static list of `NavLink`s plus a dark-mode toggle (reads `localStorage.up_dark_mode`). **Android:** `networkIdVm.load()` → `GET` network id for the "My UltimatePro ID" card; notification toggle states come from local `NotificationPreferences`.

### entry_points
- Web: bottom-nav / menu "Settings".
- Android: bottom-nav "More".

---

## ACTIONS

> Each row's `end_state` is "navigates to <sub-page>". All 11 web sub-page routes are registered in App.jsx (verified), no broken links.

---

### `settings.company`
- **label:** Company Profile
- **section:** business
- **actors:** owner
- **purpose:** Open company profile (name, logo, contact, address).
- **visibility:** always.
- **route_chain:** `NavLink → /settings/company` (→ `CompanyProfile`)
- **side_effects:** navigation only.
- **end_state:** Company Profile sub-page.
- **parity:** MATCH, Android Business → "Company Profile" (`onCompanyProfile`).
- **status:** OK

### `settings.team`
- **label:** Team Members
- **section:** business
- **actors:** owner
- **purpose:** Manage app users, roles, access.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/team` (→ `UserManagement`)
- **side_effects:** navigation only.
- **end_state:** Team Members sub-page.
- **parity:** MATCH, Android Business → "Team Members" (`onTeamMembers`).
- **status:** OK

### `settings.technicians`
- **label:** Roster Technicians
- **section:** business
- **actors:** owner
- **purpose:** Manage field techs without app logins.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/technicians` (→ `RosterTechs`)
- **side_effects:** navigation only.
- **end_state:** Roster Technicians sub-page.
- **parity:** MATCH, Android Business → "Technicians" (`onTechnicians`).
- **status:** OK

### `settings.review-platforms`
- **label:** Review Platforms
- **section:** business
- **actors:** owner
- **purpose:** Manage review links sent with receipts.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/review-platforms` (→ `ReviewPlatforms`)
- **side_effects:** navigation only.
- **end_state:** Review Platforms sub-page.
- **parity:** MATCH, Android Business → "Review Platforms" (`onReviewPlatforms`).
- **status:** OK

### `settings.online-booking`
- **label:** Online Booking
- **section:** business
- **actors:** owner
- **purpose:** Configure the customer self-booking link.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/online-booking` (→ `OnlineBooking`)
- **side_effects:** navigation only.
- **end_state:** Online Booking sub-page.
- **parity:** MATCH, Android Business → "Online Booking" (`onOnlineBooking`).
- **status:** OK

### `settings.job-sources`
- **label:** Job Sources
- **section:** business
- **actors:** owner
- **purpose:** Track where jobs come from.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/job-sources` (→ `JobSources`)
- **side_effects:** navigation only.
- **end_state:** Job Sources sub-page.
- **parity:** MATCH, Android Business → "Job Sources" (`onJobSources`).
- **status:** OK

### `settings.job-types`
- **label:** Job Types
- **section:** business
- **actors:** owner
- **purpose:** Pick the company's trades and curate the job-type options shown when creating a job (new-job chips + jobs-list filter + booking services all derive from this set). [P3.8]
- **visibility:** always.
- **route_chain:** `NavLink → /settings/job-types` (→ `JobTypes`)
- **side_effects:** PUT /company/trades (set trades); POST /company/job-types (add type); DELETE /company/job-types/:id (soft-deactivate). Reads GET /company/trades + GET /company/job-types.
- **end_state:** Job Types sub-page.
- **parity:** MATCH, Android Business → "Job Types" (`onJobTypes` → `JobTypesScreen`).
- **status:** OK

### `settings.membership-plans`
- **label:** Membership Plans
- **section:** business
- **actors:** owner
- **purpose:** Define recurring service plans.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/membership-plans` (→ `MembershipPlans`)
- **side_effects:** navigation only.
- **end_state:** Membership Plans sub-page.
- **parity:** MATCH, Android Business → "Membership Plans" (`onMembershipPlans`). (Note: the *standalone* `/memberships` web nav route was flagged missing in an earlier batch, this Settings sub-page route is registered and works.)
- **status:** OK

### `settings.custom-fields`
- **label:** Custom Fields
- **section:** business
- **actors:** owner
- **purpose:** Add custom data fields to jobs/customers/estimates.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/custom-fields` (→ `CustomFields`)
- **side_effects:** navigation only.
- **end_state:** Custom Fields sub-page.
- **parity:** MATCH, Android Business → "Custom Fields" (`onCustomFields`).
- **status:** OK

### `settings.automation`
- **label:** Ailot (Automation Rules)
- **section:** business
- **actors:** owner
- **purpose:** Smart automation rules.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/automation` (→ `AutomationRules`)
- **side_effects:** navigation only.
- **end_state:** Ailot / Automation Rules sub-page.
- **parity:** MATCH, Android Business → "⚡ Ailot" (`onAilot`).
- **status:** OK

### `settings.integrations`
- **label:** Integrations (QuickBooks)
- **section:** business
- **actors:** owner
- **purpose:** Connect QuickBooks Online and other tools.
- **visibility:** always.
- **route_chain:** `NavLink → /settings/integrations` (→ `Integrations`)
- **side_effects:** navigation only.
- **end_state:** Integrations sub-page.
- **parity:** MATCH, Android Business → "Integrations" (`onIntegrations`).
- **status:** OK

### `settings.notifications`
- **label:** Notifications
- **section:** preferences
- **actors:** owner, office
- **purpose:** Manage notification preferences.
- **visibility:** always.
- **route_chain:** web `NavLink → /settings/notifications` (→ `Notifications` sub-page)
- **side_effects:** navigation (web) / inline toggles (Android).
- **end_state:** Notifications sub-page (web).
- **parity:** DIVERGENT, **web navigates to a Notifications sub-page**; **Android has no sub-page**, it shows inline toggles right on the "More" screen (New Jobs, Job Status Updates, Partner Jobs, New Bookings, Estimate Signed) writing to device-local `NotificationPreferences` via `notifPrefs.setX(...)`. So the web sub-page and the Android inline toggles are different surfaces for the same concept.
- **status:** PARTIAL
- **status_note:** 2026-12-16 QA#147: Android now has one "Notification settings" item that opens the Push / Email / Text grid (same server settings as the web sub-page); the inline switches are gone. See notifications.md CURRENT. History: Web nav resolves (route registered). Android prefs are device-local, not server-synced. QA#118 (OPEN, 2026-12-04): web prefs are localStorage only too (Notifications.jsx:28,43); per the QA list the backend endpoint is a stub (not re-checked here). Detail on the Notifications map.

### `settings.dark-mode`
- **label:** Appearance, Dark Mode
- **section:** preferences
- **actors:** owner, office
- **purpose:** Toggle dark theme.
- **visibility:** always (inline toggle, no navigation).
- **route_chain:**, (UI only)
- **side_effects:** web writes `localStorage.up_dark_mode` + `document.documentElement.classList.toggle('dark')`; Android `onToggleDark`.
- **end_state:** Theme toggled.
- **parity:** MATCH, both are inline toggles on the landing; no sub-page.
- **status:** OK

### `settings.version`
- **label:** Version / Built stamp
- **section:** preferences
- **actors:** owner, office
- **purpose:** Show app version + build time.
- **visibility:** footer.
- **route_chain:**, (display only)
- **side_effects:** none.
- **end_state:** Version text shown.
- **parity:** MATCH, web `__APP_VERSION__ / __BUILD_TIME__` footer; Android `BuildConfig.VERSION_NAME (build VERSION_CODE)` + `BUILD_TIMESTAMP` in the About section.
- **status:** OK

### `settings.android-more-shortcuts`
- **label:** "More" nav shortcuts (Views / Finance / Payroll / Price Book / Network / Inventory)
- **section:** android-extras
- **actors:** owner, office
- **purpose:** On Android, the "More" screen also links to Calendar, Live Map, Reports, Estimates, Invoices, Payments, Payroll, Price Book, My Network, Inventory.
- **visibility:** Android only.
- **route_chain:** Android callbacks (`onCalendar`, `onLiveMap`, `onReports`, `onEstimates`, `onInvoices`, `onPayments`, `onPayroll`, `onPricebook`, `onNetwork`, `onInventory`)
- **side_effects:** navigation only.
- **end_state:** The respective screen.
- **parity:** ANDROID-ONLY (placement), the web app reaches these via its bottom nav / dedicated routes, not from the Settings landing. Same destinations, different entry point.
- **status:** OK

### `settings.android-ucm-id`
- **label:** My UltimatePro ID (copy / share)
- **section:** android-extras
- **actors:** owner
- **purpose:** Show the company's network ID; copy it or share via the OS share sheet.
- **visibility:** Android only.
- **route_chain:** `GET` network id (`repo.getMyNetworkId()` → `ultimatecrm_id`); copy → clipboard; share → `Intent.ACTION_SEND`
- **side_effects:** clipboard / share intent.
- **end_state:** ID copied or shared.
- **parity:** ANDROID-ONLY, the web Settings landing has no UCM-ID card.
- **status:** OK (QA#16 fixed in code 2026-12-04, not yet deployed; was PARTIAL). Earlier: PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#16 fixed in code 2026-12-04 (not yet deployed): Android label now reads "ULTIMATEPRO ID"; not tested on Android yet (emulator sign-in pending). QA#16 (OPEN, 2026-12-04): heading reads "MY ULTRAPRO ID" (SettingsScreen.kt:194), should be "MY ULTIMATEPRO ID".

### `settings.android-sign-out`
- **label:** Sign Out
- **section:** android-extras
- **actors:** owner, office
- **purpose:** Log out (with a confirm dialog).
- **visibility:** Android only (on this screen).
- **route_chain:** confirm dialog → `onLogout`
- **side_effects:** ends the session.
- **end_state:** Signed out.
- **parity:** ANDROID-ONLY (on this screen), the web Settings landing has no Sign-Out row; web logout lives elsewhere in the app chrome.
- **status:** OK

---

## SCREEN-LEVEL DRIFT FLAGS

- **Android "More" ≠ web "Settings".** Android's screen is a combined nav hub + settings menu: it adds Views (Calendar / Live Map / Reports), Finance (Estimates / Invoices / Payments), Payroll, Price Book, My Network, Inventory, a "My UltimatePro ID" card, and Sign-Out, none of which are on the web Settings landing (web reaches those via its own nav). Same destinations, different placement.
- **Notifications is a sub-page on web but inline toggles on Android.** Web `/settings/notifications` is a dedicated screen; Android shows 5 inline toggles writing **device-local** `NotificationPreferences` (not server-synced). The two are not the same surface.
- **Updated 2026-12-04: 12 web sub-page routes registered** (App.jsx:130-141, Job Types added). Originally: **All 11 web sub-page routes are registered** (App.jsx:121–131), every Settings landing link resolves; no 404s. The 11 sub-pages are the remaining unmapped screens tracked in the index.
- **UNVERIFIED:** whether the web app exposes the Android-only items (UCM-ID card, inline notification prefs, in-settings logout) anywhere else; the sub-page internals (deliberately out of scope for this landing map).

## 2026-12-13 permissions build (David, batch 2)
- Settings stays behind team_settings view. Office manager has team_settings full but not invite_team (Team writes) or company_payments (QuickBooks connect/sync). Dispatcher has team_settings view (sees the team list, no Add).

## 2026-12-13 batch 1
- New Settings entry Payment Methods (web /settings/payment-methods): see payments.md. Ailot holds Auto dispatch: see automation.md.

## 2026-12-14 Sign Out on phone web (staging)
- **Phones had no Sign Out** (it was only in the desktop sidebar, hidden below 768px). Now: bottom bar **More** → red **Sign Out** at the bottom of the sheet → "Sign Out?" / "You will be signed out of UltimatePro." → **Sign Out** / Cancel. Same place and words as Android (More, Account, Sign Out). Desktop sidebar unchanged. VERIFIED Playwright 390px: signs out to /login and clears the session.

## 2026-12-15 David's 110: Billing Agreement
- New Settings entry **Billing Agreement** (web /settings/billing-agreement; Android Settings, owner/admin with team_settings:full). One big text box with the company's default agreement text (starts as the plain default), Save, and Reset to Default (confirm). `GET /billing-agreements/meta`, `PUT /billing-agreements/template {text}` ('' = plain default). Each customer's agreement can still be edited before it is sent. VERIFIED staging web + Android emulator; API save/reset tested.

## 2026-12-16 David's 102 item 22: Who supplies parts? (web + Android, on Payment Methods)
- Company only / Tech only / Both (pick per part), default Both. `GET/PUT /company/parts-settings` (PUT needs team_settings full). It limits the Add Part choices on web, Android and the roster job link. Job source is separate: anyone whose own "See job source" switch is on (David's answer 1, 2026-12-16).
- **2026-12-19 Tax Rules (David, both apps):** the Settings item and screen title "Tax Areas" are renamed **"Tax Rules"** (David: "I would change the name of tax areas screen to tax rules"); hints that point there say "Settings, Tax Rules" and the save message says "Tax rules saved". Route /settings/tax and the areas inside are unchanged. New switch **"Add tax automatically"** above "Take tax off before the split". On: new estimates, invoices and manual closings get the job city's tax area when the money goes to the company (W2, 1099 or roster tech set to charge through the company, or no tech). Off (default): no tax unless someone taps Add tax. Stored as settings.tax.auto_apply; PUT /company/tax-settings without it keeps the stored value.

## 2026-12-24: company at the top, My Account (staging, both apps)
- Company logo and name at the top of every screen; tap to switch when the person has two or more companies (team-members.md, `company-picker`).
- My Account: Change password and Change email, only by the person (team-members.md).

- **My Account > Sign-in protection** (only people in several companies): own cell, new backup codes, approve another device. See `team-members.confirm-person`. Added 2026-12-24 (staging, both apps).
