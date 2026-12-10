# Sol — Sun & Shadow Planner

This app adopts the shared trekm / BaseCentral PWA baseline at baseline
version 2026-12-09. Read `../pwa/shared/rules/PWA_BASELINE.md` when the sibling
toolbox checkout is available, or the verbatim copy at
`docs/shared/PWA_BASELINE.md` otherwise. This app's own instructions add its
domain rules, compatibility floor and storage/backup requirements. Preserve the
app's stricter requirements; app-specific rules stay in this file.

## Project boundary

- Static, buildless PWA for `https://sol.basecentral.link` on DreamHost. No
  server runtime, accounts, analytics or uploads.
- Local-first: solar calculations, saved places, readings and preferences work
  offline. Only OpenStreetMap map tiles and Nominatim place search need a
  connection. The timezone database is bundled and works offline.
- Target iPhone 6 / iOS 12.5.x / Safari 12, in Safari and from the Home Screen,
  alongside supported modern browsers. Physical-device testing remains pending;
  do not claim device verification from desktop checks.
- Read `README.md`, `docs/CODEMAP.md`, `docs/DESIGN.md` and
  `docs/VERIFICATION.md` before changing behavior. Update them with material
  changes.
- Runtime files are listed in `deploy-files.txt`; the server never needs Node,
  Python or a build step.

## Solar and shadow rules

- Use the NOAA solar-position formulas in `js/solar.js` for years 1900–2100.
  Azimuth is measured from north, clockwise. Altitude is geometric elevation
  above the horizon; presentation may round but stored values keep precision.
- Sunrise and sunset use a solar-centre altitude of −0.833° (refraction and
  solar radius). Twilights use −6° (civil), −12° (nautical) and −18°
  (astronomical). Golden hour is the interval between −4° and +6°; blue hour is
  between −6° and −4°. State that these are conventional planning definitions,
  not measured local conditions.
- Handle polar day, polar night and thresholds that are never crossed. Do not
  invent event times or a false percentage.
- Shadow length is `height / tan(altitude)` for a flat ground plane; shadow
  direction is the sun azimuth plus 180°. The footprint is a rectangle with
  width, depth and facing bearing; the silhouette is the convex hull of the base
  and projected top corners. This is a planning approximation, not a terrain or
  building model. There is no shadow when the sun is at or below the horizon.
- Timezone handling: use the bundled `tz-lookup` for an IANA zone, then
  `Intl.DateTimeFormat` for offsets and daylight saving. Allow a manual UTC
  offset. Events use the offset at local noon; note that a transition day can be
  off by an hour. The automatic zone is a best-effort lookup, not an authority.
- The car-parking use case uses the shadow compass only: the user compares a
  chosen shade-source footprint/height with a parking spot. Do not imply a
  terrain, building or satellite shade model.

## Data, backup and sharing

- One localStorage record holds settings, the current view state, up to 100
  saved places and up to 500 timestamped readings. Validate on load; a failed
  write must not claim success.
- Canonical backup: versioned UTF-8 JSON, `app=basecentral-sol`, `schema=1`,
  including settings (language, theme, season arcs), the current place/time and
  all saved places and readings. Import preview is mandatory: merge or replace,
  `Restore preferences` checked by default, atomic commit, 2 MiB limit.
  Older/invalid backups must not alter existing data.
- A shared link is base64url JSON in the URL fragment. It contains the location,
  date and time, so warn that the link is personal. It is never uploaded.
- Saved readings are a planning log, not the canonical source of truth for solar
  calculations. Recompute from the stored place and time when displaying; keep
  the stored reading values as a record.
- The backup status is labelled “Exported”, never “saved on disk” or verified.
  Failed exports and previews do not count as complete backups.

## Online features and privacy

- Use OpenStreetMap tiles and Nominatim search only when the user invokes map or
  search. Include attribution, respect the providers’ usage policies, throttle
  repeated searches, and never cache tiles or API responses in the service
  worker. Core work must remain usable when they fail or are offline.
- Do not send saved places, readings, notes or diagnostics automatically. Place
  search sends the typed query; the map sends tile requests for the visible
  area. A shared link is generated locally.
- Diagnostics may include the app version, browser details, language, theme and
  cache status. Exclude coordinates, place names, readings, notes, credentials
  and tokens.

## Compatibility and implementation

- Keep startup code classic JavaScript compatible with Safari 12: no optional
  chaining, nullish coalescing, `Array.prototype.at`, `String.prototype.replaceAll`,
  `Object.fromEntries`, `File.text()`, `replaceChildren` or `dialog.showModal`.
  Use `FileReader`, bounded data and feature detection.
- Leaflet 1.9.4 and tz-lookup are vendored locally and license files are kept.
  Leaflet is loaded lazily only when the map dialog opens. Map tiles are never
  precached. Keep the app shell, calculations and settings usable without them.
- The service worker precaches the complete release shell and exposes
  `CACHE_STATUS` and `SKIP_WAITING`. Updates activate only after an explicit user
  action. Bump `VERSION` in `sw.js`, `js/config.js`, HTML `data-version`, asset
  query strings and manifest together on runtime releases.
- Use the shared local control kit and SVG icon family. Keep 44 × 44 CSS-pixel
  touch targets, no page-level horizontal scrolling, 2 px control and 4 px panel
  corners, the shared helper font and localized accessible names.
- Keep the app a single-screen shell: the page itself must not scroll. Put
  secondary controls in dialogs or tabs, and let only bounded panes such as the
  hourly table, dialog bodies and long reading lists scroll internally.
- English and European Portuguese cover the complete interface, including
  dynamic errors, event names, table headings, dialogs, help and diagnostics.
- Theme options are light, dark and system. They are preferences and are
  included in backups; they do not alter stored readings.

## Verification and deployment

- Run the documented checks:

  ```sh
  node tests/solar.mjs
  node tests/rules.mjs
  python3 tests/browser-smoke.py   # optional: needs Playwright and a local browser
  python3 -m http.server 8765     # manual smoke test
  ```

- Browser checks must cover language switching, date/time changes, saved
  places/readings, backup export and import, share links, offline reload, map
  loading/failure, narrow widths, focus and the update status. Physical iPhone 6
  and Safari 12 evidence remains required before claiming that target.
- Deployment uses `scripts/deploy.sh` with the reviewed allowlist. It is a
  separate, explicit action; do not deploy from tests or ordinary edits.
  Preserve unrelated host files and check cache headers for `sw.js`,
  `index.html` and the manifest.
