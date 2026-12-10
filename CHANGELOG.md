# Changelog

## 1.1.0 — 2026-12-10

- Single-screen shell: the app fills the visible viewport and the page no longer
  scrolls. Location, date/time, object size, timezone and saved readings moved
  into focused dialogs.
- Compact context bar with current place, date/time, Now and timezone offset;
  saved places and readings are reached from the header.
- Hourly table split into 00–06, 06–12, 12–18 and 18–24 blocks; event times use
  a compact two-column list.
- Landscape layout keeps the compass and readouts side by side on short screens.
- Updated English and European Portuguese labels and browser checks for the new
  layout and dialogs.

## 1.0.0 — 2026-12-09

- Initial static, buildless PWA.
- Shadow compass for a rectangular object with height, width, depth and facing
  bearing; flat-ground shadow length and direction.
- 2D SVG sun path with optional solstice and equinox arcs.
- Sunrise, sunset, solar noon, golden/blue hour and twilight timeline and table.
- Any location on Earth (GPS, OpenStreetMap map picker, Nominatim search, manual
  coordinates and saved places) and any date from 1900 to 2100.
- Automatic IANA timezone lookup (bundled `tz-lookup`) with manual UTC offset.
- English and European Portuguese, light/dark/system themes, shared controls and
  helper font.
- Local saved places and timestamped readings, cross-window conflict detection,
  Undo for deletions and truthful save status.
- JSON backup/restore with checked Restore preferences, merge/replace preview,
  PNG/PDF diagram export and shareable state links.
- Offline shell, verified cache readiness, controlled updates and installation
  guidance.
