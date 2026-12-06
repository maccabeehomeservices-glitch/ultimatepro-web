# Screen Map, Inventory

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `inventory` |
| `display_name` | Inventory |
| `surfaces` | android, web |
| `route_android` | `inventory` → `InventoryScreen`; `inventory/trucks/{truckId}` → `TruckStockScreen`; `inventory/restock-requests` → `RestockRequestsScreen`; `inventory/restock-requests/{requestId}` → `RestockRequestDetailScreen` (InventoryScreens.kt) |
| `route_web` | `/inventory` → `Inventory` (Inventory.jsx); `/inventory/trucks/:truckId` → `TruckStock` (pages/inventory/TruckStock.jsx); `/inventory/restock-requests` → `RestockRequests`; `/inventory/restock-requests/:requestId` → `RestockRequestDetail` (pages/inventory/). API calls in lib/api-inventory-extra.js. _2026-12-05: sub-routes need registering in App.jsx (not yet wired)._ |
| `primary_actors` | owner, manager, tech |
| `purpose` | Track parts across the warehouse and each truck: edit counts, move warehouse stock onto a truck, request and fulfill restocks, and auto-deduct truck stock when a job completes. Gated by an inventory-enabled setting. |
| `last_verified` | 2026-12-05 · web parity build in code (not deployed, not tested): QA#89, #90, #91, #120 addressed; Truck Stock + Restock list/detail pages added. Prior: 2026-12-04 · QA#1-57 fixes in code (not deployed): fixed: QA#49 (not tested: needs a save on staging), QA#50 (not tested: needs a save on staging), QA#51 (not tested: needs a save on staging). Prior: 2026-12-04 · re-verified vs staging code (QA pass). QA items added: #49, #50, #51, #89, #90, #91, #120 (all OPEN). Transfer-to-truck is only PARTLY FIXED: right route, wrong id (QA#50). Prior: 2026-06-07 · Tier 3 Batch 1: transfer-to-truck fixed — web now POSTs the registered `/inventory/trucks/:truckId/send-items` (was `/inventory/transfer`, 404). Both platforms move stock server-side (warehouse −qty / truck +qty). Prior: 2026-05-31 Stage-1 audit, 79940c8. |

### load_sequence
`GET /inventory/settings` (enabled gate; auto-creates a row). When enabled: `GET /inventory/warehouse` + `GET /inventory/trucks`. Web My Truck tab (web-only): `GET /inventory/tech-truck/:userId` then `GET /inventory/trucks/:id/stock`. Truck Stock page: `GET /inventory/trucks` (title) + `GET /inventory/trucks/:id/stock` + `GET /inventory/warehouse`. Restock pages: `GET /inventory/restock-requests?status` (detail loads the full list and finds by id, like Android). All inventory routes are auth-gated (`router.use(auth)`).

### entry_points
- Both: More/Settings → Inventory. (Pricebook restock shortcut also opens a request dialog on Android; web has no Pricebook shortcut, it offers Request Restock on My Truck and Truck Stock.)
- Inventory header "Restock Requests" → restock list; Trucks tab "View Stock" → Truck Stock; Truck Stock "Requests" → restock list; list card → detail.

---

## ACTIONS

---

### `inventory.settings-toggle`
- **label:** Enable Inventory
- **section:** stock
- **actors:** owner, manager
- **purpose:** Turn the whole inventory feature on/off (gates deduction + the screens).
- **visibility:** Android InventoryScreen shows an "Enable Inventory" button when disabled; web exposes the toggle in the Settings module (not the Inventory page).
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `GET /inventory/settings` · `PUT /inventory/settings`
- **request_body:** `{ enabled }`
- **side_effects:** upserts `inventory_settings.enabled`.
- **end_state:** Inventory enabled/disabled.
- **failure_modes:** none.
- **parity:** MATCH (2026-12-05, in code, not deployed): web Inventory.jsx now gates on `GET /inventory/settings` and shows the same "Enable Inventory" card. Earlier: PARTIAL, same endpoint; Android hosts the toggle on the Inventory screen. _2026-12-04 correction: web has NO toggle; `inventoryApi.getSettings/updateSettings` (lib/api.js:718-722) have no caller and Settings.jsx has no inventory entry._
- **status:** OK (QA#91/QA#120 enable gate built on web 2026-12-05, not tested). Earlier: PARTIAL (QA#91, QA#120, 2026-12-04, OPEN)
- **status_note:** When disabled, the on-completion deduction is skipped. Web `/inventory` opens directly; Android is behind "Enable Inventory". Std: A.

### `inventory.warehouse-edit`
- **label:** Warehouse item count (Save)
- **section:** stock
- **actors:** owner, manager
- **purpose:** Set the on-hand count of a warehouse item.
- **visibility:** Warehouse tab.
- **precondition:** n/a
- **confirm:** n/a
- **route_chain:** `PUT /inventory/warehouse/:id`
- **request_body:** web `{ quantity }`; B reads `{ qty_on_hand, min_qty }`
- **side_effects:** should update `warehouse_inventory.qty_on_hand`.
- **end_state:** web: nothing saved, but shows "Quantity updated".
- **failure_modes:** B COALESCEs the missing `qty_on_hand` to the old value (inventory.js:78-95).
- **parity:** DIVERGENT, Std: A.
- **status:** OK (QA#49 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#49, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-05:** web warehouse card now matches Android: stepper + Save (only when changed, sends `{qty_on_hand}` only), Edit opens a Min Qty modal (`{min_qty}` only), shows Min. **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#49 fixed in code 2026-12-04 (not yet deployed): web sends qty_on_hand; not tested: needs a save on staging. Web sends `quantity` (Inventory.jsx:93). Also the web stepper starts at 0: `getQty` reads `quantity`/`qty`, B sends `qty_on_hand` (Inventory.jsx:68-71,207).
### `inventory.truck-stock-edit`
- **label:** Truck item count (Save)
- **section:** stock
- **actors:** owner, manager
- **purpose:** Set the on-hand count of an item on a specific truck.
- **visibility:** Trucks tab (web) / `TruckStockScreen` (Android).
- **precondition:** a truck is selected.
- **confirm:** n/a
- **route_chain:** `PUT /inventory/trucks/:truckId/stock/:itemId`
- **request_body:** `{ qty_on_hand, min_qty }`
- **side_effects:** updates `truck_inventory.qty_on_hand`/`min_qty`.
- **end_state:** Count saved.
- **failure_modes:** none.
- **parity:** MATCH (2026-12-05, in code, not deployed): truck stock editing moved to web TruckStock.jsx with Android's 800ms debounced diff (send-items / return-items), max = truck qty + warehouse qty, plus Remove (DELETE stock row, qty returned to warehouse). The overwrite editor on the Trucks tab is gone. Earlier: DIVERGENT. Web overwrites with `PUT stock/:itemId {qty_on_hand, min_qty}` (Inventory.jsx:108); Android applies the difference as send-items / return-items, so warehouse stock moves too (InventoryViewModel.kt:196-223). Std: A.
- **status:** OK (QA#90 fixed in code 2026-12-05, not tested). Earlier: BROKEN (QA#90, 2026-12-04, OPEN)
- **status_note:** Warehouse and truck totals drift apart after a web edit. The web stepper also starts at 0 (`getTruckQty` reads `quantity`/`qty`; Inventory.jsx:78-81,288), so a web save can set a wrong count.
### `inventory.my-truck`
- **label:** My Truck (on-hand + low-stock)
- **section:** stock
- **actors:** tech
- **purpose:** A tech sees their own truck's stock and low-stock flags.
- **visibility:** My Truck tab.
- **precondition:** the user has an assigned truck.
- **confirm:** n/a
- **route_chain:** `GET /inventory/tech-truck/:userId`
- **request_body:** n/a
- **side_effects:** read-only (returns truck + `item_count` + `low_stock_count`).
- **end_state:** Truck stock shown.
- **failure_modes:** none.
- **parity:** WEB-ONLY tab (Android has no My Truck screen; it uses the same lookup for the Pricebook restock shortcut). 2026-12-05: web now loads the truck via tech-truck, then `GET trucks/:id/stock`, and offers Request Restock. Earlier: B returns only the truck row; web read `items`/`stock` from it. Std: A.
- **status:** OK (QA#89 fixed in code 2026-12-05, not tested). Earlier: BROKEN (QA#89, 2026-12-04, OPEN)
- **status_note:** Web My Truck tab is always empty. Android uses the endpoint as a truck lookup, then loads `GET trucks/:id/stock` (Navigation.kt:709-721).

### `inventory.qa91-web-missing-actions`
- **label:** Inventory actions missing on web
- **section:** stock
- **actors:** owner, manager
- **purpose:** Create/delete truck, add warehouse item, return items from a truck, fulfil restock, enable inventory.
- **visibility:** Android only.
- **route_chain:** `POST /inventory/trucks` · `DELETE /inventory/trucks/:id` · `POST /inventory/warehouse` · `POST /inventory/trucks/:truckId/return-items` · `PUT /inventory/restock-requests/:id/fulfill` · `PUT /inventory/settings`
- **parity:** MATCH (2026-12-05, in code, not deployed): web now has Add Truck, Remove Truck, Add to Warehouse (pricebook materials), edit Min Qty, return-items (truck stepper decrement), fulfill (RestockRequestDetail.jsx), Enable Inventory. Earlier: ANDROID-ONLY. Std: A.
- **status:** OK (QA#91 built 2026-12-05, not tested). Earlier: PARTIAL (QA#91, 2026-12-04, OPEN)
- **status_note:** QA#91.
### `inventory.transfer-to-truck`
- **label:** Transfer (warehouse → truck)
- **section:** move-stock
- **actors:** owner, manager
- **purpose:** Move a warehouse item onto a truck.
- **visibility:** web Warehouse tab "→ Truck"; Android "Send items to truck" on `TruckStockScreen`.
- **precondition:** a destination truck + quantity.
- **confirm:** transfer modal.
- **route_chain:** both `POST /inventory/trucks/:truckId/send-items` (truckId in path). _(2026-06-07: web fixed — was `POST /inventory/transfer`, unregistered → 404.)_
- **request_body:** `{ items: [{ pricebook_item_id, qty, min_qty, is_permanent }] }` (web sends one item; Android may batch).
- **side_effects:** decrement warehouse, increment truck — server-side, both platforms. Pre-checks warehouse stock; 400 if insufficient.
- **end_state:** stock transferred (warehouse −qty, truck +qty).
- **failure_modes:** `400` insufficient warehouse stock; `404` truck not found.
- **parity:** DIVERGENT. Both call `send-items`, but web sends the wrong id.
- **status:** OK (QA#50 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#50, 2026-12-04, OPEN). Route fix of 2026-06-07 is real; the transfer still fails.
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#50 fixed in code 2026-12-04 (not yet deployed): web sends pricebook_item_id; not tested: needs a save on staging. Web sends `transferItem.id` (the `warehouse_inventory` row id) as `pricebook_item_id` (Inventory.jsx:167). B's pre-check finds no warehouse row, counts 0 available and returns 400 "Insufficient warehouse stock" (inventory.js:253-266). Std: A. _Old note: web always 404s (posted to the unregistered `/inventory/transfer`); that part is fixed._

### `inventory.request-restock`
- **label:** Request Restock
- **section:** move-stock
- **actors:** tech, manager
- **purpose:** Ask the office to restock selected truck items.
- **visibility:** Android: Pricebook screen restock dialog (tech's own truck). Web (2026-12-05): My Truck tab and Truck Stock page "Request Restock" (shared RequestRestockModal: permanent items preselected, on-hand shown, notes). Earlier web: Trucks tab "Request Restock".
- **precondition:** ≥1 item selected.
- **confirm:** restock modal (items + quantities).
- **route_chain:** `POST /inventory/restock-requests`
- **request_body:** `{ truck_id, items:[{pricebook_item_id, item_name, qty_requested}], notes }`
- **side_effects:** inserts a `restock_requests` row (status `pending`) + `restock_request_items`.
- **end_state:** Request sent to office.
- **failure_modes:** none observed.
- **parity:** DIVERGENT. Web sends the `truck_inventory` row id as `pricebook_item_id` (Inventory.jsx:120,137); B stores it as given (inventory.js:395-401). Std: A.
- **status:** OK (QA#51 fixed in code 2026-12-04, not yet deployed; was BROKEN). Earlier: BROKEN (QA#51, 2026-12-04, OPEN)
- **status_note:** **UPDATE 2026-12-04 (QA#1-57 fix pass, in code, not deployed):** QA#51 fixed in code 2026-12-04 (not yet deployed): web sends pricebook_item_id; not tested: needs a save on staging. B inserts the request header, then each item (inventory.js:389-401). `restock_request_items.pricebook_item_id` references `pricebook_items` (db/migrations.js:252-255), so the item insert fails: web shows "Failed to send restock request" and an empty pending request is left behind.
### `inventory.restock-fulfill`
- **label:** Fulfill Request
- **section:** move-stock
- **actors:** owner, manager
- **purpose:** Fulfill a pending restock request (adds the fulfilled quantities to the truck).
- **visibility:** Android `RestockRequestDetailScreen` ("Fulfill Request"); web `RestockRequestDetail.jsx` (same, StepperInput per item, default = qty requested). The old web read-only Restock Requests tab was replaced by the `/inventory/restock-requests` page (2026-12-05).
- **precondition:** a pending request.
- **confirm:** per-item fulfilled quantities.
- **route_chain:** `PUT /inventory/restock-requests/:id/fulfill`
- **request_body:** `{ items:[{pricebook_item_id, qty_fulfilled}] }`
- **side_effects:** sets `restock_request_items.qty_fulfilled`, **adds to `truck_inventory.qty_on_hand` (+= qty_fulfilled, upsert)**, sets request `status='fulfilled'`, `fulfilled_at`, `fulfilled_by`.
- **end_state:** Truck stock increased; request closed.
- **failure_modes:** none observed.
- **parity:** MATCH (2026-12-05, in code, not deployed).
- **status:** OK (built 2026-12-05, not tested). Earlier: PARTIAL (QA#91, 2026-12-04, OPEN)
- **status_note:** Earlier Android-only.
### `inventory.completion-deduction`
- **label:** Auto-deduct on job completion
- **section:** auto
- **actors:** system
- **purpose:** Subtract used parts from the assigned tech's truck when a job completes.
- **visibility:** automatic (no button).
- **precondition:** `inventory_settings.enabled` and the assigned tech has an active truck.
- **confirm:** n/a
- **route_chain:** automatic in `POST /jobs/:id/status` (status=completed); plus a manual `POST /inventory/deduct-job/:jobId`.
- **request_body:** manual `{ truck_id, items:[{pricebook_item_id, qty}] }`
- **side_effects:** **automatic** (jobs.js ~898–929; ~1071-1100 as of 2026-12-04): when enabled, finds the tech's truck and runs `UPDATE truck_inventory SET qty_on_hand = GREATEST(0, qty_on_hand − used)` for each invoice line item with a `pricebook_item_id`. The **manual** endpoint decrements the given items on a given truck (`GREATEST(0, qty − qty)`).
- **end_state:** Truck stock reduced by the job's parts.
- **failure_modes:** none observed (errors are caught/logged, never block completion).
- **parity:** MATCH, the deduction is server-side and fires from job completion regardless of surface.
- **status:** OK
- **status_note:** Driven by invoice line items' `pricebook_item_id`; items without one aren't deducted.

---

## SCREEN-LEVEL DRIFT FLAGS

- **Web "Transfer to Truck": route FIXED 2026-06-07, still broken (QA#50).** It now posts `send-items`, but with the warehouse row id as `pricebook_item_id`, so B returns 400 every time. _Old text: it posted to the unregistered `POST /inventory/transfer` (404)._
- **QA#1-57 fix pass 2026-12-04 (in code, NOT committed or deployed):** fixed: QA#49 (not tested: needs a save on staging), QA#50 (not tested: needs a save on staging), QA#51 (not tested: needs a save on staging).
- **2026-12-04 QA pass (all OPEN):** QA#49 (warehouse edit no-op with success toast), QA#50 (transfer wrong id), QA#51 (restock wrong id), QA#89 (My Truck empty), QA#90 (truck edit overwrites; web steppers start at 0), QA#91 (web missing actions), QA#120 (web opens directly, A behind the toggle).
- **2026-12-05 web parity build (in code, not deployed, not tested):** Enable gate, Add/Remove Truck, Add to Warehouse, edit Min, Truck Stock page (diff stepper, Remove, Send Items), Restock Requests list + detail with Fulfill. Web-only kept: My Truck tab, warehouse "Truck" transfer, Request Restock on Truck Stock. Manual `/deduct-job` still has no UI on either platform (API function exported only).
- _Superseded 2026-12-05:_ **Restock fulfill is Android-only**, web lists restock requests read-only; only Android's `RestockRequestDetailScreen` fulfills (`PUT /restock-requests/:id/fulfill`, which adds to truck stock).
- **Enable toggle lives in different places**, Android InventoryScreen ("Enable Inventory"); web in the Settings module. Same `PUT /inventory/settings`. _2026-12-04 correction: web has no toggle anywhere (QA#120)._
- **On-completion deduction is automatic + server-side**, fires inside `POST /jobs/:id/status` (completed) when enabled, deducting invoice line items from the tech's truck; a separate manual `/deduct-job` endpoint also exists.
- **UNVERIFIED:** exact web Settings location/host of the inventory toggle; Android InventoryScreen warehouse-edit + my-truck specifics; whether `/deduct-job` (manual) has any UI caller. _2026-12-04: resolved. No web toggle exists; manual `/deduct-job` has no UI caller (Android `InventoryViewModel.deductJobParts` is unused)._

## 2026-12-05 QA test with made-up stock (staging, demo company)
- **Test data left on staging:** pricebook materials QA Hinge (QA-Hinge) and QA Spring (QA-Spring); warehouse QA Hinge 3 / min 2, QA Spring 3 / min 1; truck "QA Truck 1" assigned to Demo Owner holding QA Hinge 7, QA Spring 3. Throwaway trucks QA Truck 2 (web) and a second test truck (Android) were added and removed (soft delete, is_active=false).
- **Add Truck (both apps):** "Assigned to" is now a team-member picker (GET /users) that sends assigned_to_id + assigned_to_type "tech" + the name. Before, both apps took a typed name with no user id, so GET /inventory/tech-truck/:userId never found a truck: web My Truck was always empty (QA#89). VERIFIED: web My Truck shows the linked truck; the Android picker saves the user id.
- **Android Request Restock is unreachable (OPEN, David):** the only Android entry is an icon on the Route.PRICEBOOK screen, and no screen navigates to that route (Settings > Price Book opens pricebook/manage). So an Android user can never create a restock request. Web offers it on My Truck and Truck Stock.
- **tech-truck picks LIMIT 1 with no order:** two trucks assigned to one person show an arbitrary one.
- **Android Trucks tab:** removed a dead outer "+" button (empty onClick) that covered the tab's real Add Truck button, so + did nothing. VERIFIED.
- **Stock moves (QA#90):** VERIFIED on web and Android. Sends add to the truck (3 then 2 more = 5), the truck stepper sends or returns the difference, warehouse + truck stayed 10 at every step, and both apps show the same numbers.
- **Not tested:** Fulfill restock. POST /inventory/restock-requests emails OFFICE_EMAIL on staging, so no request was created (the OFFICE_EMAIL inbox is not the owner's own; a request at 15:06 the same day, on "QA Test Truck", was most likely made by this session's earlier test, so one office email probably went out then). Found in code: PUT /restock-requests/:id/fulfill adds to the truck without taking from the warehouse, and has no status check (a fulfilled request can be fulfilled again). David's call.
- **Still open:** an existing truck cannot be reassigned or unassigned (no edit UI; PUT /trucks/:id uses COALESCE so null cannot clear).
