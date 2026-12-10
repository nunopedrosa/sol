# Sol design and approved scope

Decisions recorded on 2026-12-09 from the clarification questions. The
single-screen layout and dialogs were revised on 2026-12-10.

## Purpose

Sol is a planning tool for the sun and shadows at any place on Earth and any
date or time. The selected use cases are:

- garden and architecture planning;
- photography and film;
- hiking and navigation;
- solar energy;
- learning and general exploration;
- keeping a car out of the sun (using the shadow compass only).

The app is not a surveying, navigation, terrain, building or satellite-shade
product. Values are geometric planning estimates.

## Views

The app shell is fixed to the viewport. The page itself never scrolls; only
bounded panes (the hourly table, dialog bodies and long reading lists) may
scroll internally. Secondary controls are grouped in dialogs so the active view
keeps as much of the screen as possible.

- **Shadow compass** is the main screen. It shows the selected place and time,
  the sun’s azimuth/altitude and the shadow of a rectangular object with height,
  width, depth and facing bearing. Object dimensions open from the sliders
  button.
- **Sun path** is a 2D SVG polar/azimuth-altitude chart. It can overlay June
  solstice, December solstice and equinox arcs.
- **Timeline** shows sunrise, sunset, solar noon, golden and blue hours and
  civil/nautical/astronomical twilight on a 24-hour bar and list.
- **Table** shows event times and hourly azimuth, altitude, shadow length and
  shadow direction. Hourly values are split into 00–06, 06–12, 12–18 and
  18–24 blocks, so all 24 hours are reachable without scrolling.

Location, date/time, object size, timezone and saved readings open in dialogs.

## Location and time

- Location sources: device GPS, an OpenStreetMap map picker, Nominatim place
  search, manual latitude/longitude and saved places.
- Up to 100 named places are stored locally, with coordinates, timezone and
  object defaults.
- Date and time can be any date from 1900 to 2100, past or future. The date/time
  dialog has a scrubber and an exact time field; the context bar repeats the
  current date and time, and “Now” uses the selected place’s zone.
- Timezone: automatic from the bundled `tz-lookup` database where possible,
  with a manual UTC offset override. Daylight-saving offsets come from the
  browser’s `Intl` data. Events use the offset at local noon; a transition day
  can be off by an hour.
- Units are metric only (metres and degrees).

## Shadows

- Flat ground is assumed.
- Shadow length is `height / tan(altitude)`.
- Shadow direction is the sun azimuth plus 180°.
- The object is a rectangle with width (east–west), depth (north–south) and a
  facing bearing. The silhouette is the convex hull of the base rectangle and
  the top rectangle projected along the shadow vector.
- There is no shadow when the sun is at or below the horizon.
- “Keep the car out of the sun” deliberately uses this compass: the user sets the
  height/footprint of the shade source and compares it with the parking spot. No
  target-point shade search, obstruction plan or satellite shade model is
  included in v1.

## Data and portability

- One bounded localStorage record holds settings, current state, saved places
  (max 100) and timestamped readings (max 500). A reading stores the place, date,
  time, object dimensions, sun position, shadow values and an optional note.
- Complete backup: JSON with `app=basecentral-sol`, `schema=1`, settings,
  current state, places and readings. Import preview offers merge or replace and
  a checked “Restore preferences” option; commit is atomic.
- PNG and PDF export render the active diagram locally. The PDF embeds a JPEG
  rendering of the diagram and does not require a server.
- Share links encode the current state in the URL fragment. They contain the
  location, date and time; the app warns about this.

## Online scope and privacy

- OpenStreetMap tiles and Nominatim search are online-only and user-invoked.
  They use attribution and are not cached by the service worker.
- `tz-lookup` is bundled and offline.
- No accounts, analytics, telemetry or personal-data uploads. Diagnostics exclude
  places, readings, notes, coordinates and credentials.

## Visual and platform choices

- Own identity: warm paper/navy/amber light theme and a deep-navy dark theme.
- Single-screen shell: header, context bar, tabs, the active view and a compact
  status line fill the viewport. The shell height follows the browser’s visible
  viewport; no page-level scrolling is allowed.
- Light, dark and system themes; the preference is backed up.
- English and European Portuguese with the shared flag pull-down after Settings.
- Shared 2 px control / 4 px panel corners, 44 px touch targets, shared helper
  font and local SVG action icons.
- iPhone 6 / iOS 12.5.x / Safari 12 is the compatibility target. AR is deferred;
  an optional compass overlay is not part of v1.
- The map and search are optional enhancements; core work must stay usable
  without them.
