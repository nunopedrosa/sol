# Sol verification

Last updated: 2026-12-10, app version 1.1.0.

## Automated checks run

### Solar and shadow

`node tests/solar.mjs` checks known NOAA positions and event times:

- Greenwich at the 2026 March equinox: altitude ≈ 38.45°, azimuth ≈ 177.6°.
- London at 2026 June solstice noon: altitude ≈ 61.93°, azimuth ≈ 178.9°.
- London at 2026 December solstice noon: altitude ≈ 15.05°, azimuth ≈ 180.3°.
- Equator at 2026 June solstice noon: altitude ≈ 66.56°, azimuth ≈ 1.1°.
- Lisbon 2026-06-21: sunrise 06:12, solar noon 13:38, sunset 21:05 WEST.
- Polar day/night thresholds return no invented event times.
- Shadow length/direction and rotated footprint hull are checked for known
  values; no shadow is returned below the horizon.

### Rules and assets

`node tests/rules.mjs` checks:

- all classic scripts parse;
- no optional chaining, nullish coalescing, `Array.prototype.at`,
  `String.prototype.replaceAll`, `Object.fromEntries`, `File.text`,
  `replaceChildren` or `dialog.showModal` in startup code;
- the manifest is valid JSON with scoped icons;
- the service-worker precache list references existing local files;
- version markers agree across `js/config.js`, `index.html`, `manifest.webmanifest`
  and `sw.js`;
- the backup application identifier and schema are stable.

### Browser smoke test (desktop Chromium)

`python3 tests/browser-smoke.py` starts a local HTTP server and checks, using
Playwright with an installed Chrome/Chromium:

- the app loads with no console or page errors;
- the shadow compass, sun path, timeline and table render;
- English/Portuguese switching updates the interface and document title;
- date and time changes recalculate the readouts; the date/time dialog updates
  the context bar, and “Now” is available there;
- object dimensions can be edited in the object dialog;
- coordinates, saved places and saved readings open in dialogs; deleting a
  reading offers Undo and restores it;
- the table switches between the event list and 6-hour hourly blocks, and all
  24 hours are reachable;
- a second window that changes saved data raises a visible conflict, reports
  “Not saved”, and can reload the latest data without overwriting it;
- JSON backup export and re-import preview work;
- PNG and PDF downloads are produced; `qpdf --check` reports no syntax or
  stream encoding errors for the generated PDF (the file starts with
  `%PDF-1.4`);
- share links reload the encoded place, date and time;
- the map loads with OpenStreetMap tiles when online;
- offline place search reports that a connection is needed;
- the service worker reaches “Ready offline”;
- the page has no horizontal overflow and no page-level vertical scrolling at
  320×568, 375×667, 667×375, 768×1024 and 1100×950 px.

Observed on 2026-12-10 with Chrome headless on macOS and a local HTTP server:
all checks passed; no console errors.

## Not yet verified

- Physical iPhone 6 running iOS 12.5.x / Safari 12, in Safari and from the Home
  Screen. Desktop Chromium is not evidence for that target. In particular, the
  single-screen shell uses `window.innerHeight` to follow Safari’s visible
  viewport; that behaviour is not device-verified.
- The actual filesystem download flow on iOS Safari and Home Screen mode. The app
  provides ordinary downloads, `navigator.share` where available and clipboard
  fallbacks, but device behaviour is untested.
- A real PDF viewer and print output. The PDF structure and header were checked;
  visual pagination and fonts were not inspected on a physical device.
- OpenStreetMap/Nominatim production terms, rate limits and CORS from the final
  `sol.basecentral.link` origin.
- Host cache headers and service-worker update behaviour on DreamHost. The
  deployment has not been performed.
- Screen-reader navigation and enlarged-text/zoom combinations beyond the
  automated narrow-width checks.

Do not claim these as verified until they are exercised and recorded here.
