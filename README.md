# Sol — Sun & Shadow Planner

A local-first PWA for the sun’s position, path and shadows anywhere on Earth,
at any date and time.

## What it does

- **Shadow compass** — enter an object height, footprint and facing bearing;
  see the shadow direction and length on a north-up compass. This is also the
  parking-shade workflow: compare a chosen shade source with a parking spot.
- **Sun path** — a 2D SVG azimuth/altitude arc for the selected day, with
  optional June solstice, December solstice and equinox arcs.
- **Timeline** — sunrise, sunset, solar noon, golden and blue hours, and
  civil/nautical/astronomical twilight.
- **Table** — event times and hourly azimuth, altitude and shadow values,
  grouped into 6-hour blocks.
- **Saved places and readings** — named locations and timestamped planning
  notes, stored on the device.
- **Backups, PNG/PDF and share links** — a complete JSON backup with a checked
  “Restore preferences” option, local diagram export, and a link that encodes
  the current place, date and time.
- **Single-screen shell** — the app fills the viewport with no page scrolling.
  Location, date/time, object size and saved readings open in dialogs; long
  lists scroll only inside their own bounded pane.

## Privacy and connectivity

- No accounts, analytics or uploads.
- Calculations, saved places, readings and settings work offline.
- Map tiles and place search use OpenStreetMap when you invoke them and need a
  connection. The timezone lookup is bundled and works offline.
- Saved data lives in this browser on this device. Export a backup before
  clearing site data or moving to another device.

## Run locally

The app is static; no build step is required:

```sh
cd ~/github/pwa/sol
python3 -m http.server 8765
```

Open <http://127.0.0.1:8765/>. Service workers and installation prompts work on
`localhost`, not reliably from a `file://` URL.

## Checks

```sh
node tests/solar.mjs
node tests/rules.mjs
python3 tests/browser-smoke.py
```

The browser check is optional and needs Playwright plus an installed Chromium
or Chrome. It starts its own local server. See
[`docs/VERIFICATION.md`](docs/VERIFICATION.md) for what was verified and what
still needs a physical iPhone 6 / Safari 12.

## Deployment

`scripts/deploy.sh` publishes only the reviewed files in `deploy-files.txt` to
the configured public directory. It is host-side, pull-only and refuses a dirty
checkout. Production deployment is a separate, explicit action; no deployment
has been performed by this project.

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Structure

- [`AGENTS.md`](AGENTS.md) — app rules and the adopted shared baseline.
- [`docs/shared/PWA_BASELINE.md`](docs/shared/PWA_BASELINE.md) — verbatim shared
  baseline, vendored from the toolbox.
- [`docs/CODEMAP.md`](docs/CODEMAP.md) — where the code and data live.
- [`docs/DESIGN.md`](docs/DESIGN.md) — approved scope and calculation choices.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — public allowlist and host steps.
