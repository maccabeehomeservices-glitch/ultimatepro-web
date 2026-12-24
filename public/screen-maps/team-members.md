# Screen Map, Team Members

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `team-members` |
| `display_name` | Team Members |
| `surfaces` | android, web |
| `route_android` | `TeamMembersScreen` + `TeamMembersViewModel` (TeamMembersScreen.kt) |
| `route_web` | `/settings/team` → `UserManagement` (`pages/settings/UserManagement.jsx`) |
| `manages_table` | `users` (app accounts: owner/admin/manager/technician/dispatcher) |
| `primary_actors` | owner, admin |
| `purpose` | Manage the company's app users, list, invite/create, edit role+contact, deactivate, reactivate. **Web fixed (Tier 2.1, 2026-06-06): web now sends `first_name`/`last_name` + the valid role enum, renders split names + an Inactive badge, and has reactivate, matching Android.** |
| `last_verified` | 2026-12-15 · One profile per team member: the Edit screen now holds details, role and permissions, the full pay setup and the company card fees (see `team-members.profile-97`). Tested web + Android as owner and admin. Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): partly fixed: QA#44 (still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage), QA#45 (still open: gear only shows for techs with earnings in the range). Prior: 2026-12-04 · re-verified vs staging code (QA pass): QA#95 (Android can't reset permission overrides) on edit + permissions-grid, now PARTIAL; QA#45 (no tech pay on web) added as `team-members.qa45-tech-pay`. Web Tier 2.1 fixes confirmed in code. Prior: 2026-06-07 · Granular permissions PHASE 1 (FOUNDATION, NO ENFORCEMENT): `users.permissions` JSONB added (null = role template); `backend/utils/permissions.js` source of truth (9 sections × 4 levels + role templates + `hasPermission`/`resolvePermissions`/`validatePermissions`); `GET /users/permission-schema`; permission grid on Add/Edit (both platforms); "Add/Edit Team Member" rename. **Phases 2a/2b/2c (DONE): `requirePermission` + own-scope middleware enforce all 9 sections server-side; the seam (`canApproveEarnings`) delegates to `hasPermission`. Phase 3a-0: login/register + /me return `permissions_resolved`; web `can()` + android `canPermission()` helpers. Phase 3a (web + android, DONE): controls + nav hidden client-side per permission to mirror the server. Web Sidebar (Payments/Reports/Payroll) + Android "More"/Settings entries (Reports/Payroll/Payments/Job Sources/Review Platforms/Team Members/Integrations/Technicians) hidden when the section level is below `view`. Write controls gated both platforms: Add Team Member = team_settings:full; Add Customer / Charge Payment / Collect Deposit = customers/payments edit_self; Add pricebook item = pricebook:edit_self, edit/delete = full; payroll Mark-Paid = accounting_earnings:full; source/review writes = respective full; Delete job/estimate = jobs/est_inv:full. Creates (New Job, estimate/invoice) NOT hidden (all roles ≥ edit_self). Driven by `permissions_resolved` (login/register/me) via web `can()` / android `canPermission()`.** Prior: 2026-06-06 Tier 2.1 web fix. |

### load_sequence
Both: `GET /users` → `SELECT id, first_name, last_name, email, phone, role, …, is_active, hourly_rate, commission_pct, permissions, … ` (Phase 1 added `permissions`). **No `name` column is returned** (only `first_name`/`last_name`). The Add/Edit forms also `GET /users/permission-schema` → `{ sections, levels, role_templates }` to render the permission grid from one backend authority. `users.permissions` is JSONB, nullable (`null` = use the role template); it stores only OVERRIDES (sections that differ from the role default). Returned in `safeUser` + both GET selects.

### gating
`GET /users` = any authenticated user. **`POST /users`, `PUT /users/:id`, `DELETE /users/:id`, `PUT /users/:id/reactivate`, `GET /users/permission-schema` are all `ownerOrAdmin`.** Editing an `owner` row requires you to *be* the owner (users.js:102). You cannot deactivate your own account (users.js:141).

### permissions model (Phase 1, foundation only — NO ENFORCEMENT)
Single source of truth: `backend/utils/permissions.js`. **9 sections** (`jobs, customers, estimates_invoices, payments_refunds, pricebook, accounting_earnings, reports, job_sources_commissions, team_settings`); **4 levels** `none < view < edit_self < full` (`RANK 0..3`). `ROLE_TEMPLATES` per the locked grid (owner/admin all `full`; manager/dispatcher/technician per spec). `resolvePermissions(user)` = `override[section] ?? template[role][section] ?? 'none'`. `hasPermission(user, section, level)` = `RANK[resolved] >= RANK[level]` — **DEFINED + EXPORTED but called by ZERO routes this phase** (grep-verified). `validatePermissions` drives the 400 on bad section/level. Storage: only overrides are saved; role-template changes propagate live to non-overridden users. Enforcement is Phase 2; the `canApproveEarnings` migration is Phase 3 (seam untouched here).

### entry_points
- Web: Settings → "Team Members" (`/settings/team`).
- Android: "More" → Business → "Team Members".

---

## ACTIONS

---

### `team-members.list`
- **label:** List users
- **section:** list
- **actors:** owner, admin
- **purpose:** Show all team members with role badges.
- **visibility:** on open.
- **route_chain:** `GET /users` (ordered role, first_name)
- **request_body:** n/a
- **side_effects:** read-only.
- **end_state:** User cards.
- **failure_modes:** none. Web renders `${first_name} ${last_name}`, avatar from `first_name[0]`, and an **Inactive** badge (+ dimmed row) for `is_active=false`.
- **parity:** MATCH, both render split names, email, phone, role badge, and an Inactive badge for deactivated users.
- **status:** OK
- **status_note:** Fixed Tier 2.1 (2026-06-06): web now reads `first_name`/`last_name` (was `u.name`).

### `team-members.create`
- **label:** Add / invite user
- **section:** write
- **actors:** owner, admin
- **purpose:** Create a new team member with a password.
- **visibility:** "+ Add User" (web) / PersonAdd (Android).
- **precondition:** owner/admin.
- **confirm:** n/a
- **route_chain:** `POST /users` → validates `first_name`, `last_name`, `email`, `password`(≥8), `role∈{admin,manager,technician,dispatcher}` → bcrypt hash → INSERT → `safeUser`
- **request_body:** `{first_name, last_name, email, phone, role, password, permissions?}` (both platforms). `permissions` is an optional partial OVERRIDE object (delta vs role template); omitted/null = use the role template.
- **side_effects:** inserts a `users` row (on success), incl. `permissions` JSONB when overrides were set.
- **end_state:** New user in list.
- **failure_modes:** duplicate email → 409; password missing (web blocks client-side before POST); **invalid permission section/level → 400** (`validatePermissions`).
- **parity:** MATCH, both send the correct keys, the valid role set (`technician/dispatcher/manager/admin`, default `technician`), and the permission grid delta.
- **status:** OK
- **status_note:** Phase 1 (2026-06-07) added the permission grid (see `team-members.permissions-grid`). Stored only; nothing enforces it yet.

### `team-members.edit`
- **label:** Edit user
- **section:** write
- **actors:** owner, admin
- **purpose:** Change a user's contact/role (and optionally password on Android).
- **visibility:** ✏️ per row (non-owner on web; non-owner & active on Android).
- **precondition:** owner/admin; editing an owner requires being the owner.
- **confirm:** n/a
- **route_chain:** `PUT /users/:id` → COALESCE update of first_name,last_name,email,phone,role,color,hourly_rate,commission_pct (+password if sent)
- **request_body:** `{first_name, last_name, email, phone, role, (password if entered), permissions?}` (both platforms). `permissions` COALESCEs (omit = unchanged); a partial override object.
- **side_effects:** updates the `users` row (incl. `permissions = COALESCE($9, permissions)`).
- **end_state:** Updated card.
- **failure_modes:** 404 if not found; editing an `owner` row requires being the owner (users.js:102); **invalid permission section/level → 400**.
- **parity:** MATCH, both edit all fields + the permission grid; web's password is optional on edit (blank = keep current).
- **status:** PARTIAL
- **qa:** QA#95 (OPEN, 2026-12-04): Android sends `permissions: null` to reset (TeamMembersScreen.kt:137,157) but Gson drops nulls (NetworkClient.kt:47), so COALESCE keeps old overrides (users.js:129). Web's null is stored as JSON null and resets. Std: web.
- **status_note:** Phase 1 (2026-06-07): edit form seeds the grid from existing overrides ?? role template; saves the delta. Stored only; nothing enforces it yet.

### `team-members.reminder-channels`
- **CURRENT 2026-12-18 (3):** the line reads "Reminder before each job: 30 min before, by Push, Email" (or "Off"), read-only, time from `GET /settings/tech-reminder`, with "Change the time in Settings > Notifications. Each person picks Push, Email or Text in their own Notifications." Same on Android. History below:
- **label:** "Job reminders: Push, Email" line in the edit form (existing members only), read-only, with "Each person picks these in their own Notifications settings."
- **source:** GET /api/users `reminder_channels` (the person's job_reminder channels). Web data-testid reminder-channels; Android TeamMemberFormDialog.
- **parity:** MATCH (2026-12-18, staging).

### `team-members.permissions-grid`
- **label:** Permission grid (9 sections × None/View/Edit-self/Full)
- **section:** write
- **actors:** owner, admin
- **purpose:** Set a team member's granular access per section, defaulting to the role template, overridable per cell. PHASE 1: stored + editable + displayed; **enforced by nothing yet** (Phase 2).
- **visibility:** inside the Add + Edit Team Member forms (web Modal; Android scrollable `AlertDialog`). Hidden for `owner` (shows a "Full access" note).
- **precondition:** `GET /users/permission-schema` loaded.
- **confirm:** n/a (part of the form save).
- **route_chain:** schema `GET /users/permission-schema`; saved via the create/edit `POST`/`PUT /users` `permissions` field.
- **request_body:** delta-only `permissions` object — sections equal to the role default are omitted; `null`/empty = pure role template.
- **side_effects:** none until saved (then stored as `users.permissions` JSONB).
- **end_state:** Overrides persisted; `resolvePermissions` returns template-merged-with-overrides.
- **failure_modes:** bad section/level → 400 (`validatePermissions`).
- **parity:** MATCH, web renders a 4-button row per section; Android renders `FilterChip`s in a scrollable AlertDialog. Selecting a role re-seeds the grid to that template and clears overrides (with a "Reset to [role] defaults" note) on both.
- **status:** PARTIAL
- **qa:** QA#95 (OPEN, 2026-12-04): on Android the reset is not saved (null dropped by Gson), old overrides stay. Std: web.
- **status_note:** Phase 1 foundation (2026-06-07). `hasPermission` exists in `backend/utils/permissions.js` but is wired to NO route — zero behavior change.

### `team-members.qa45-tech-pay`
- **label:** Set tech pay (rate, commission, worker type)
- **section:** write
- **actors:** owner, admin
- **purpose:** Set a technician's hourly rate, commission %, worker type and material policy.
- **visibility:** web: nowhere; Android: Payroll tech card gear (Pay Settings).
- **route_chain:** web none. Intended `PUT /payroll/tech-settings/:userId`.
- **side_effects:** none on web.
- **end_state:** web can't set tech pay.
- **parity:** Web form sends only name, email, phone, role, password, permissions (UserManagement.jsx:114-131). Android has Pay Settings in Payroll, but it is broken (QA#44).
- **status:** PARTIAL
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#44 partly fixed in code 2026-12-04 (not yet deployed): Android pay fields load and save via /payroll/tech-settings; still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage; not tested: needs a save on staging. QA#45 partly fixed in code 2026-12-04 (not yet deployed): web Payroll gear opens TechPaySettingsModal (/payroll/tech-settings); still open: gear only shows for techs with earnings in the range; tested on web. QA#45 (OPEN, 2026-12-04). Std: the Android screen once QA#44 is fixed.

### `team-members.delete`
- **label:** Remove (deactivate) user
- **section:** write
- **actors:** owner, admin
- **purpose:** Revoke a user's access.
- **visibility:** 🗑 per non-owner row.
- **precondition:** owner/admin; not your own account.
- **confirm:** confirm modal/dialog.
- **route_chain:** `DELETE /users/:id` → `UPDATE users SET is_active = false` (soft delete, never truly removed)
- **request_body:** n/a
- **side_effects:** sets `is_active = false`.
- **end_state:** User deactivated.
- **failure_modes:** 400 if you target your own id; 404 if not found.
- **parity:** MATCH, both call `DELETE /users/:id` (soft delete) and both copy now says "Deactivate" / "can reactivate later".
- **status:** OK
- **status_note:** Fixed Tier 2.1 (2026-06-06): web copy reworded to "Deactivate … You can reactivate them later" (was "removed / cannot be undone"); web now shows an Inactive badge and a reactivate control.

### `team-members.reactivate`
- **label:** Reactivate user
- **section:** write
- **actors:** owner, admin
- **purpose:** Restore a deactivated user.
- **visibility:** a Refresh/♻️ icon on inactive non-owner rows (both surfaces).
- **precondition:** owner/admin.
- **confirm:** n/a
- **route_chain:** `PUT /users/:id/reactivate` → `UPDATE users SET is_active = true`
- **request_body:** n/a
- **side_effects:** sets `is_active = true`.
- **end_state:** User active again.
- **failure_modes:** 404 if not found.
- **parity:** MATCH, web added a ♻️ reactivate button on inactive rows (Tier 2.1) → `usersApi.reactivate(id)`; Android uses a Refresh icon.
- **status:** OK
- **status_note:** Web now surfaces reactivate (was Android-only).

### `team-members.back`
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

- **RESOLVED (Tier 2.1, 2026-06-06) — `name` vs `first_name`/`last_name`.** Web now sends and renders the split fields, so list names render, create works, and edit persists name changes. (Was: single `name` key broke all three.)
- **RESOLVED (Tier 2.1) — web role `<select>`.** Now exactly `technician / dispatcher / manager / admin` (default `technician`), matching the API enum; `tech`/`owner` removed. Owner is intentionally excluded (owners are not created/edited here).
- **Still OPEN, now QA#45 (2026-12-04):** web has no pay input anywhere; Android has Payroll Pay Settings but it is broken (QA#44). Original: **`commission_pct` / `hourly_rate` have no input on EITHER surface.** The API accepts them on create/update, but neither screen sends them (so they stay at the `0` default). **Deferred:** editable pay fields ship with the granular permission system, not Tier 2.1.
- **`worker_type` & `material_policy` are `users` columns** (added by `migrate_materials.sql`) but `users.js` never reads or writes them, they're managed elsewhere, not on this screen. **`pay_model` does not exist** as a column anywhere (the task's guess).
- **RESOLVED (Tier 2.1) — soft-delete semantics.** `DELETE /users/:id` only sets `is_active=false`. Web copy now reads "Deactivate … You can reactivate them later", web shows an Inactive badge, and web has a reactivate control, matching Android.
- **Granular permissions PHASE 1 (FOUNDATION, 2026-06-07) — NO ENFORCEMENT.** Added `users.permissions` JSONB (null = role template), `backend/utils/permissions.js` (single source of truth), `GET /users/permission-schema`, and the permission grid on Add/Edit (both platforms). `hasPermission` is defined + exported but **wired to zero routes** (grep-verified) — the app behaves exactly as before; permissions are stored + editable + displayed only. Renamed "Add/Edit User" → "Add/Edit Team Member" (web). Enforcement = Phase 2; the `canApproveEarnings` migration = Phase 3 (seam untouched).
- **Update 2026-12-04:** the "NO ENFORCEMENT / wired to zero routes" notes above are history; permissions are now enforced server-side via `requirePermission` (e.g. users.js:55, roster-techs.js:17, sources.js:29, payroll.js:132).
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** partly fixed: QA#44 (still open: phone2, address, emergency contact, preferred pay and internal notes still have no server storage), QA#45 (still open: gear only shows for techs with earnings in the range).
- **QA pass 2026-12-04:** QA#95 open (Android can't null a value; permission reset ignored). QA#45 open.
- **`commission_pct`/`hourly_rate` still not editable here** (unchanged) — separate from the permission system; not added in Phase 1.

## 2026-12-11 batch (G6): QA#126 (David's 78) own row, leave and rejoin the team
- **Rule (David 2026-12-11):** anyone, owner included, can edit their team details and remove themselves as a team member / technician without being locked out. The login (email, password, role, owner access) is separate and stays.
- **Server:** migration 0048 adds users.on_team (default true). PUT /auth/me/team {on_team} changes only on_team for the signed-in user (is_active, which sign-in checks, is untouched). GET /users leaves off-team people out unless include_off_team=true (Team Members screens pass it); GET /users/technicians leaves them out. GET /auth/me and every user payload carry on_team. Deactivate (DELETE /users/:id) is unchanged and still refuses your own account.
- **Team Members (both apps):** your own row says (you), has Edit (the owner row too; the owner's role is not sent) and Leave / Rejoin team; others keep Edit / Remove / Reactivate; "Not on team" badge.
- **My Account (both apps, every role):** web /account (sidebar avatar, mobile More > My Account), Android More > Account > My Account: edit first/last name and phone (PUT /auth/me), Leave team (confirm) / Rejoin team.
- **VERIFIED on staging (Demo Owner):** web Leave from My Account: /auth/me still 200, is_active true, on_team false, left out of GET /users, shown as "Not on team" with Rejoin in Team Members; Rejoin restores. Owner edited own phone from Team Members (role stayed owner), restored. Android My Account Leave then Rejoin (server on_team false then true, is_active true); Android Team Members own row shows (you), Edit my details, Leave.

- **QA#95 FIXED (both apps):** editing a member with no permission overrides sends {} (reset to the role template); null was ignored by the server (COALESCE) on web and dropped by Gson on Android, so a reset kept the old overrides. Code check.
- **QA#45:** the tech pay gear shows only for techs with a card in the period on BOTH apps (Android shows the same cards), so the apps match; a per-tech pay entry for techs with no jobs would be new UI.

## 2026-12-13 permissions build (David, batch 2): SUPERSEDES the Phase 1 "no enforcement" notes above
- Model (backend utils/permissions.js): 9 level sections + 18 on/off switches; the screens show 10 sections (the 9 + Partners). Roles (stored value → label): owner Owner (unchangeable), admin Admin, manager **Office manager**, dispatcher Dispatcher, **billing Billing (new, migration 0052 users_role_check)**, technician **Team technician**. Packages per David's Dec 13 calls. Overrides stored in users.permissions incl. `toggles`.
- Enforced on the server: requirePermission / requireToggle (refunds, mark_completed, reopen_jobs, modify_done_jobs, job_history, customer_history, adjust_pay, approve_payout, financial_reports, invite_team, company_payments (QuickBooks), partners_send/manage/settle; see_job_source / see_item_cost / see_job_profit strip fields from job and price book responses). 'View' = view all; only 'Own only' is scoped. cards_on_file: no route exists yet (reserved).
- Team writes (POST/PUT/DELETE/reactivate /users, custom roles, invite) need **invite_team**; GET /users and the schema need team_settings view.
- web: "+ Add" (invite_team) opens a **role list**: Admin, Office manager, Dispatcher, Billing, Team technician, Roster technician (→ /settings/technicians?new=1), saved custom roles (Delete), New role. Role **setup screen**: contact, Role, Permissions = 10 sections with a summary each (tap: None/View/Own only/All + switches), "Custom: changed from the X package", **Save as new role** (POST /users/custom-roles), Commission %, Hourly rate, Map color, **Email a login invite** (default; POST /users send_invite → /invite/:token set-password page, 7 days) or Password. Row label = saved role name, else role label + "(Custom)"; "Invite sent" badge + Resend invite (POST /users/:id/invite).
- android: same flow (TeamMembersScreen.kt), built in parallel; see the Android commit.
- Verified on staging: live probes per role (owner/admin/manager/dispatcher/billing/technician) match the packages; Playwright permissions-build.spec.js (role list + Dispatcher setup).

## 2026-12-15 "Can edit price book" (David)
- New toggle in the team member's permissions, Price book section (server-driven list, both apps): **Can edit price book**. Off (technician default) = see, use and add items, no edit/delete (even his own). On = full price book. Admin and Office manager have it on by default. Office staff whose price book was already set to All by hand keep it until the toggle is set (8807be8).
- Note: the level buttons still offer "All" for a technician; without the toggle the server caps it at "Own only" (view + add). "Own only" is the label for view + add in this section.
- **tested (staging):** toggle shown on web Edit Tess > Price book; owner turned it on for Tess (stored) and back off.

## UPDATE 2026-12-15: one profile per person

### `team-members.profile-97`
- **label:** Edit (team member) = the person's profile: details, role, permissions (incl. Can edit price book and the job source switches), Pay setup, card fees, map color, password.
- **surfaces:** web `UserManagement.jsx` edit modal (pay form shared from `TechPaySettingsModal.jsx` `PayFields`); Android `TeamMemberFormDialog` (pay fields shared from `TechPaySettingsScreen.kt` `PayFields` + `TechSettingsViewModel.loadPay/savePay`).
- **pay setup:** worker type, pay type (commission, hourly, hourly plus commission, salary, salary plus commission), rates, salary period, parts / card fees off before commission, tax in the split, pay notes. Saved only through `PUT /payroll/tech-settings/:id`, and only when changed. The quick Commission % / Hourly fields stay on Add only.
- **card fees:** UPDATE 2026-12-16 (David: card fee per person). One field per payment method, labeled "<Method> % (company X%)". Blank = the company fee for that method; a number (0 counts) replaces it for jobs this person works. Saved in the same pay save as `fee_overrides` on `PUT /payroll/tech-settings/:id` (the whole map is sent; blank fields are left out; 0 to 20%, else 400 "Card fee must be 0 to 20%"). Used by the job split (profit.js gatherSplitInputs) and the simulator. backend 35269de (migration 0072_person_fee_overrides: users.fee_overrides + roster_techs.fee_overrides, JSONB {method_key: pct}); web a391bd2 0b9e32d 0d5b2d7; Android 6752e0a 4091bd8.
- **tested 2026-12-16 staging:** web: TEST technician Card 5 saved, reopened showing 5, cleared back to {} . Android: same (5 saved, reopened 5, cleared). API: simulator $100 card, tech 30%: company fee 0 gives tech $30; person 5% gives fee $5, tech $28.50; 25% refused; restored. Real job path (simulator with job_id): team member Tess JOB-00070 ($200 card, $50 refund) person 5% gives fee $10 (on the full charge), tech $60 to $56; a person 0% beats a roster tech's old 3% CC fee (JOB-00032 fee $15 to $0, tech $154 to $160); a card the tech collected himself (JOB-00067) stays at $0 fee. All restored. Web layout: one column on phones (390px), two from 640px (253092d).
- **visibility:** Pay setup shows when the viewer has Accounting Full and the `adjust_pay` switch, never on the owner row. Editing people needs `invite_team` (owner, admin); office manager, billing, dispatcher, technician cannot open another person's Edit.
- **roster techs:** already one screen (Roster Technicians edit: commission, CC fee, tax in the split, how jobs reach him, auto-accept, link extras, color). No change.
- **tested 2026-12-15 staging:** untouched Save changes nothing (user + pay compared before/after, web and Android); pay type change saves on both apps; admin sees Pay setup, technician does not.
- Owner's own profile also shows Pay setup (2026-12-15 follow-up).

## 2026-12-17 technician permissions (David: "what he can SEE, what he can EDIT, what he can EXPORT, each on or off")
- Every switch is per person, set by the owner on the profile (Team Members, permission package). Defaults: team technician = own data only (Can create new jobs, Inventory: see/change own truck ON; everything else OFF). Dispatcher and Billing get the company-wide switches that fit them; owner/admin/manager get all. The server enforces every one; screens hide what it refuses.
- New switches in the permission package (schema driven, both platforms): Jobs: Can create new jobs, See all jobs, All job alerts. Customers: All messages. Price book: Inventory see/change own truck, warehouse, other techs' trucks. Reports: Company numbers on Home, Export (PDF / CSV). `GET /users/technicians` no longer sends pay rates unless accounting Full or team settings.

## 2026-12-17 round 2 (David) - staging
- Two more Jobs switches in the permission package (schema driven, both apps): "Can assign techs" and "Change customer notifications (email / SMS)". Tech and billing off; dispatcher, manager, admin, owner on.

- **2026-12-19 new permission switch (reworded the same day, see below)** under Estimates & invoices: "Can add or change tax on estimates and invoices" (key change_tax). On by default for every role (everyone could add tax before); the owner turns it off per person. Roster techs on a job link keep adding tax. Not the pay setting "Tax in the split" (Take tax off / Keep tax in), which stays in the tech's pay settings.
- **2026-12-19 who charges (David, both apps):** the same switch (key change_tax) shows for a Team technician as **"Charges through the company"** (on = change_tax off), with one line under it: on "Card, ScanPay and checks go to the company. The company's tax rules apply."; off "Charges on his own system and pays the company its share on his report. He sets his own tax." A W2 (Employee in Pay setup) shows it on and locked with "W2 employees always charge through the company." (server forces it). Default for a Team technician: through the company. Office roles keep "Can add or change tax on estimates and invoices" (on). GET /users and /users/:id now return worker_type (null = employee).

## 2026-12-24: one login, several companies (David: "build the full plan for one login in several companies"), staging, both apps

### `team-members.one-login`
- **Rule:** one person has one login (table `logins`, migration 0089: email, password, session version). Each company keeps its own `users` row for that person (role, permissions, pay, `login_id`, `accepted_at`). Every existing user got a login by itself; nobody signs up again and nobody's password changes. Two old accounts with different emails stay two logins.
- **Only companies the person accepted.** A company that invites an email already in the system gets the same answer as for a new email; the company is never told the person works elsewhere. The person accepts from the link in the email.
- **Pass:** a sign-in or a switch gives a pass for ONE company (`POST /auth/switch {company_id}`). The server takes the company from the pass, never from the request. Switching to a company the person is not in: refused.
- **Removed from one company:** that pass stops at once, the others keep working. The open app moves to another of the person's companies ("Switched to X"), or to the sign-in page when none is left.

### `team-members.company-picker`
- After sign-in, only with two or more companies: "Choose a company" (logo and name). One company: no picker, no switch arrow, anywhere.
- Later: tap the company name at the top (Android: bar on every screen; web: top of the side menu, top bar on a phone) → "Your companies".
- Then a short "Switched to X" line with the logo. No logo: initials in a colored circle, the same color on web, Android and in alerts.
- Typed work that is not saved: "Unsaved changes", Stay here / Switch.

### `team-members.create` and `team-members.edit`, changed
- **The server's error shows inside the form** (red line at the top, both apps), for example "This email is already on your team".
- **Password rule:** the company types a first password only for a brand-new login. After that no company can change anyone's password or email; the email is read-only on Edit. **Send reset link** (`POST /users/:id/reset-link`) emails the person's own address.
- "Not signed in yet" shows until the person's first sign-in.
- My Account (web /account, Android More > My Account): **Change password** (`PUT /auth/change-password`: current, new, new again) and **Change email** (`PUT /auth/email`: a link goes to the new address, the email changes when it is opened). After a password change the other signed-in devices keep only the company they had open and cannot switch.

### Separation, tested on the server (company_isolation_1224, one_login_1224)
- A person in A cannot read or change B's jobs, customers, pay or files, by link or direct request, also after being removed. Two sweeps: 90 write routes without an id, 37 edit routes.
- Closed on the way (older holes): a record in A could name a person, technician, customer, job, invoice, estimate, lead or lead source of B and then show its name; a payment recorded in A could land on B's invoice (`utils/own-refs.js`, `routes/payments.js`).
- **Known:** a photo or file opens for anyone who has its exact link (public file storage), also after removal. Older behavior, not changed.

## 2026-12-24: phone code protection for people in several companies, made simpler the same day (David: "remove the backup codes and "Approve another device", and keep only a company confirming it's them, which opens only that company"), staging, both apps

### `team-members.confirm-person`
- **Why:** a company can own the mailbox a person signs in with. It resets the password, reads the email and would see the person's other companies.
- **Joining a second company** (invite page): current password, own cell confirmed with a texted code, a new password. No company sees or changes that number (`login_phones`); the phone field on the team form never counts.
- **After a reset:** a link sent by a company opens only that company. A link asked for with "Forgot password?" on the sign-in page opens nothing until the code. Switch, alerts, refresh and direct requests follow the same lock.
- **"Confirm it is you"** (sign-in page, and "Open another company" in the company list): **Text a code to ...**, or **I lost this phone**.
- **I lost this phone:** the screen shows a 6-digit number. A company types it in Team > edit person > **Confirm it is them** (`POST /users/:id/confirm-person`); that opens only that company. When every company has confirmed, all are open. A new number (My Account > Change cell phone) counts only for the companies open on that device.
- **The only owner of a company** has nobody above them to confirm. The number screen says: contact UltimatePro support, support@ultimatepro.pro. Support has no button for this yet.
- **Removed:** backup codes and Approve another device (migration 0091).
- **Texts to the confirmed cell** when the password, email or number changes. Changing the email in several companies also needs all companies open and a code; then a link goes to the new address.
- **Limits:** code lives 10 min, 5 tries, 60 s between sends, 5 an hour per person and per number, 25 wrong a day; 10 wrong numbers typed by companies an hour; 3 forgot emails an hour.
- **One company:** nothing new to do, no protection card. "Forgot password?" sends them a message to ask their office for a link.
- **Staging:** no text is sent, the code is 123456 and the screen says so. **Production:** needs UltimatePro's own number in `ULTIMATEPRO_CODE_FROM`; it refuses Seaside's number, Seaside's account and any company's number. Without it no code goes out and nobody can join a second company.
- **Known:** whoever owns the mailbox still reads what arrives there and can still lock the person out. Best fix: sign in with an own email.
