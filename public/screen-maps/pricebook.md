# Screen Map, Pricebook

> **Format:** Action-Map Schema v1. Source of truth; the HTML atlas is rendered from it.
> When code changes this screen, update this file in the same commit. Reality on disk wins.

---

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `pricebook` |
| `display_name` | Pricebook |
| `surfaces` | android, web |
| `route_android` | `pricebook` → `PricebookScreens.kt` (categories grid → item list → `ItemFormDialog`) |
| `route_web` | `/pricebook` → `Pricebook.jsx` |
| `primary_actors` | owner, admin, manager (write gated `pricebook:full`/`edit_self`) |
| `purpose` | The reusable catalog of billable line items, grouped into categories. Items are pulled into estimates/invoices via the "Pricebook" picker in the estimate builder. Each item carries name, SKU, description, unit price, cost price, item type, an image, and active state. |
| `last_verified` | 2026-12-04 · QA#1-57 fixes in code (not deployed): QA#57 partly fixed in code 2026-12-04 (not yet deployed): web Pricebook item form now has a Taxable switch (sends taxable); still open: category taxable needs a DB column, and no tax RATE is ever applied to estimate lines on either app; web build OK, not click-tested yet. Prior: 2026-12-04 · re-verified vs staging code (QA pass). QA items added: #57 (BROKEN, OPEN), #93 (PARTIAL, OPEN). Prior: 2026-07-07 · P2.14: (GAP 3) item TYPE reduced to **labor \| material** on both platforms — a pricebook item is either work performed (labor) or a part/product (material); the legacy `service`/`part` values are normalized (service→labor, part→material) on display and by a staging migration (`db/migrate_pricebook_types_p214.sql`, 10 rows service→labor). The `pricebook_items.item_type` CHECK is left permissive (labor,material,discount,service) so the estimate-line discount mechanism + legacy rows stay valid — tightening it is a separate David-gated migration. (GAP 1) WEB item form now has an image **UPLOAD** (POST /uploads → {url} → `image_url`) in addition to the URL field, matching Android's uploader. |

### load_sequence
Web: `GET /pricebook/categories` on mount; on category open, `GET /pricebook/items?category_id=`. Android mirrors via `PricebookViewModel`.

### entry_points
- **Android:** main nav / more menu → Pricebook.
- **Web:** `/pricebook` (nav), and the estimate builder "Pricebook" buttons open the picker sourced from the same items.

---

## ACTIONS

### `pricebook.add-category`
- **label:** Category / Add Category
- **actors:** owner, admin (write)
- **route_chain:** `POST /pricebook/categories { name }`
- **notes:** `pricebook_categories.type` (separate enum: labor/material/discount/service/membership/other) is NOT reduced by P2.14 — GAP 3 targets item type only.
- **QA#57 (2026-12-04, OPEN):** Android's "taxable" toggle on a NEW category is ignored: `POST /pricebook/categories` only reads `{name, type, description, image_url, sort_order}` (pricebook.js:49). `PUT /categories/:id` does read `taxable` (pricebook.js:65,74). Fix in B. **UPDATE 2026-12-04:** still OPEN (category half of QA#57 skipped: category taxable needs a DB column).

### `pricebook.edit-category` / `pricebook.delete-category`
- **label:** Edit / delete category
- **route_chain:** `PUT /pricebook/categories/:id` · `DELETE /pricebook/categories/:id` (both `pricebook:full`, pricebook.js:62,85)
- **parity:** ANDROID-ONLY. Web Pricebook.jsx only adds categories (`POST`, line 75); no edit or delete control.
- **status:** PARTIAL (QA#93, 2026-12-04, OPEN). Std: A.

### `pricebook.add-item` / `pricebook.edit-item`
- **label:** Add Item / edit pencil
- **actors:** owner, admin, manager (`pricebook:full` for edit/delete; `edit_self` to add)
- **route_chain:** `POST /pricebook/items` / `PUT /pricebook/items/:id`
- **request_body:** `{ category_id, name, sku, description, unit_price, cost_price, item_type, taxable, image_url, is_active }` (B contract; Android sends `taxable`, PricebookScreens.kt:1017,1107,1162; **web sends no `taxable`**, see QA#57)
- **QA#57 (2026-12-04, OPEN), status BROKEN:** web Pricebook has no "taxable" control (no `taxable` anywhere in Pricebook.jsx), and B `POST /items` defaults `taxable = false` (pricebook.js:151). Every web-created item is never taxed. Std: A for items. **UPDATE 2026-12-04, now PARTIAL:** QA#57 partly fixed in code 2026-12-04 (not yet deployed): web Pricebook item form now has a Taxable switch (sends taxable); still open: category taxable needs a DB column, and no tax RATE is ever applied to estimate lines on either app; web build OK, not click-tested yet.
- **item_type:** **`labor` | `material`** (P2.14 GAP 3). Web `ITEM_TYPE_OPTIONS` + Android type chips both show only these two; default `labor`. Backend create default = `labor` (routes/pricebook.js); CSV import maps any type → labor/material (routes/import.js); seed uses `labor`.
- **image (P2.14 GAP 1):**
  - **Android:** `ItemFormDialog` image picker (`PickVisualMedia`/`GetContent`) → `uploadPricebookImage` → `POST /uploads` multipart (`purpose=pricebook`, `entity_type=pricebook_item`) → `{url}` → `image_url`.
  - **Web:** item modal "Image" upload button → `uploadsApi.upload(file, 'pricebook_item', '', 'pricebook')` → `res.data.url` → `image_url`; the "Or image URL" text field remains as the secondary path. Both persist to the single `pricebook_items.image_url` column.

### `pricebook.delete-item`
- **route_chain:** `DELETE /pricebook/items/:id` (web `pricebook:full`).

---

## FIELDS (item form)

| field | type | notes |
|---|---|---|
| name | text | required |
| sku | text | optional |
| description | text | optional |
| unit_price | number | required (sell price) |
| cost_price | number | optional (feeds profit.js material cost) |
| item_type | enum | **labor \| material** (P2.14 GAP 3) |
| image_url | text/url | upload (primary) or URL (secondary) — P2.14 GAP 1 |
| category_id | select | |
| is_active | toggle | inactive items hidden from pickers |
| taxable | toggle | both apps for items (web switch added 2026-12-04, QA#57, in code, not deployed); B default false; category taxable still open |

---

## CROSS-REFERENCES
- **estimate-builder.md** — pricebook items are pulled into estimate line items via the picker; the estimate DISCOUNT (`item_type='discount'` line) is an estimate-line concept, NOT a pricebook item type (see that map).
- **profit.js** — `item_type='material'` on job/estimate line items drives material-cost vs sell allocation in the earnings engine (unchanged by P2.14; that is a LINE-ITEM type, independent of the pricebook picker).

- **QA part 1, 2026-12-05 (pushed to staging):** QA#57 category half: pricebook_categories.taxable (migration 0046), create + update save it (VERIFIED). Tax RATE on estimate lines still waits on David.

## 2026-12-11 batch (G7)
- **QA#93 FIXED (web):** category view has Edit (name + Taxable) and Delete (confirm: the category and its items are removed), same as Android (PUT/DELETE /pricebook/categories/:id). Code + build check.

## 2026-12-14 Android item screen button
- The price book item screen (Quantity, Unit Price, Taxable, Line Total) is shared by the estimate builder, invoice Add Item and job pickers. Its button now reads "Add item" / "Update item" (was "Add to Estimate" / "Update in Estimate" everywhere, also on invoices).

## 2026-12-15 tech rights (David: techs see, use and ADD; no tech edits or deletes)
- **rule:** every technician (team and roster) can see, use and add price book items; no technician can edit or delete any item or category, even one they added. Owner can turn on **"Can edit price book"** (`edit_pricebook` toggle, Team Members > permissions) per team member, which gives full price book rights.
- **server:** `utils/permissions.js` technician template `pricebook: edit_self`; resolvePermissions: toggle on = `full`, toggle off caps `full` at `edit_self`. Roster job link (`utils/job-link-gate.js`) allows `POST /pricebook/items` only. Edit/delete routes need `pricebook:full`.
- **web:** Pricebook.jsx category Edit/Delete only with `pricebook:full` (8f8e7b4). Item edit/delete were already `full`.
- **Android:** PricebookScreens.kt manage + category screens: Edit/Delete hidden without full, Add / New Item with edit_self (22a4df3).
- **tested:** resolver checked offline (tech edit_self; tech + toggle full; tech override full without toggle edit_self; manager full; dispatcher view; owner full). Not yet clicked through as a real tech login on staging.
