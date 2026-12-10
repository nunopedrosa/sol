# Sol code map

Paths are relative to the app root.

| Path | Purpose |
| --- | --- |
| `index.html` | Shell, header controls, views, dialogs and script order. |
| `app.css` | Theme tokens, layout, responsive rules, print rules and the helper font. |
| `manifest.webmanifest` | App identity, display mode, icons and theme colors. |
| `sw.js` | Complete offline shell, cache status message and controlled update. |
| `js/config.js` | Version, build and backup identity. Keep in sync with HTML, manifest and service worker. |
| `js/geo.js` | Timezone parts/offsets, local-to-UTC conversion, coordinate validation and `tz-lookup` bridge. |
| `js/solar.js` | NOAA sun position, sunrise/sunset/twilight/golden/blue events, day paths and time formatting. |
| `js/shadow.js` | Shadow length/direction, rotated footprint projection and convex hull. |
| `js/store.js` | localStorage state, validation, backup export/import and merge/replace. |
| `js/i18n.js` | English and European Portuguese catalogues and language selection. |
| `js/export.js` | Local PNG/PDF/JSON downloads, clipboard fallback and Web Share fallback. |
| `js/pwa.js` | Service worker registration, controlled updates, install prompt, cache status and diagnostics. |
| `js/ui.js` | All screens: the fixed app shell, shadow compass, sun path, timeline, paginated table, location/time/object/readings dialogs, settings and error handling. |
| `vendor/tz-lookup.js` | Bundled offline timezone lookup (CC0). |
| `vendor/leaflet/` | Vendored Leaflet 1.9.4 for the optional online map picker. |
| `shared-controls.css`, `shared-icons.svg`, `shared-chevron.svg` | Vendored shared control kit. Do not hand-edit; use `pwa/scripts/sync-controls.py`. |
| `assets/icon.svg`, `assets/icon-192.png`, `assets/icon-512.png`, `assets/icon-maskable.svg`, `assets/icon-maskable-512.png`, `assets/apple-touch-icon.png` | App icons, including a full-bleed maskable icon. |
| `assets/helper.ttf`, `assets/helper-LICENSE.txt` | Shared narrow helper font and its licence. |
| `scripts/deploy-core.sh` | Vendored shared deployment engine. Do not hand-edit; use `pwa/scripts/sync-deploy.py`. |
| `scripts/deploy.sh`, `scripts/deploy-profile.sh` | Sol-owned deployment wrapper and allowlist. |
| `deploy-files.txt` | Reviewed public inventory. |
| `tests/solar.mjs` | Deterministic solar and shadow checks. |
| `tests/rules.mjs` | Syntax, asset, backup-identity and version-consistency checks. |
| `tests/browser-smoke.py` | Optional Playwright smoke test with a local server. |

## Data flow

1. `SolStore.load()` reads the single localStorage record and validates it.
2. `js/ui.js` resolves the selected location, date/time and timezone offset.
3. `js/solar.js` computes the sun position and events; `js/shadow.js` computes the
   footprint shadow.
4. The SVG views, timeline, table and readouts are rendered from those values.
5. Changes are saved through `SolStore.save()`; readings and saved places are
   bounded lists inside the same record.

## Release markers

A runtime release must update all of these together:

- `js/config.js` (`version`, `build`, `cache`)
- `index.html` (`data-version`, script/style query strings, asset links)
- `manifest.webmanifest` (if identity or icon changes)
- `sw.js` (`VERSION`, `CACHE` and the precache list)
- `docs/VERIFICATION.md`

Documentation-only changes do not require a runtime version bump.
