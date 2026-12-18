# Screen Map, Texting pages (public, per company)

> **Format:** Action-Map Schema v1. Source of truth. Added 2026-12-18 (texting registration plan, item 4).

## SCREEN

| Field | Value |
|---|---|
| `screen_id` | `texting-pages` |
| `display_name` | Texting pages (Privacy, Terms, Opt-in) |
| `surfaces` | web (public, no login) |
| `route_web` | `/texting/:slug/:page` (page = privacy, terms, opt-in) → `TextingPages` (src/pages/TextingPages.jsx) |
| `route_android` | none (Android opens the web address from the Turn on texting screen) |
| `primary_actors` | the public, carrier reviewers |
| `purpose` | One template rendered per company at its own address: "UltimatePro provides messaging for <Company>", opt-in data never shared, message frequency, rates, STOP, HELP, contact block. These are the URLs filed in the company's campaign. |

### load_sequence
`GET /api/public/texting/:slug` (no login) → `{ slug, name, legal_name, address, email, phone, website, use_cases, use_case_text }`. 404 (page shows not found) when the slug is unknown or TEXTING_REGISTRATION is off. Never returns the EIN.

## ACTIONS
### `texting-pages.tabs`
- **label:** Privacy / Terms / Opt-in links at the top; each is its own address.
- **side_effects:** none (read-only).
- **status:** OK (checked locally 2026-12-18 with the switch on: privacy page renders the company name).
