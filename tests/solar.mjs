import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Solar = require('../js/solar.js');
const Shadow = require('../js/shadow.js');

function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    label + ': expected ' + expected + ' ±' + tolerance + ', got ' + actual);
}

const greenwich = Solar.position(new Date('2026-03-20T12:00:00Z'), 51.4779, -0.0015);
near(greenwich.altitude, 38.45, 0.2, 'Greenwich equinox altitude');
near(greenwich.azimuth, 177.62, 0.3, 'Greenwich equinox azimuth');

const londonJune = Solar.position(new Date('2026-06-21T12:00:00Z'), 51.5074, -0.1278);
near(londonJune.altitude, 61.93, 0.2, 'London June altitude');
near(londonJune.azimuth, 178.86, 0.3, 'London June azimuth');

const londonDecember = Solar.position(new Date('2026-12-21T12:00:00Z'), 51.5074, -0.1278);
near(londonDecember.altitude, 15.05, 0.2, 'London December altitude');
near(londonDecember.azimuth, 180.34, 0.4, 'London December azimuth');

const equatorJune = Solar.position(new Date('2026-06-21T12:00:00Z'), 0, 0);
near(equatorJune.altitude, 66.56, 0.2, 'Equator June altitude');
near(equatorJune.azimuth, 1.05, 0.4, 'Equator June azimuth');

const lisbon = Solar.eventsFor(2026, 6, 21, 38.7169, -9.1399, 60);
near(lisbon.sunrise, 372.04, 2, 'Lisbon sunrise minutes');
near(lisbon.solarNoon, 818.37, 2, 'Lisbon solar noon minutes');
near(lisbon.sunset, 1264.70, 2, 'Lisbon sunset minutes');
assert.equal(Solar.formatMinutes(lisbon.sunrise).text, '06:12');
assert.equal(Solar.formatMinutes(lisbon.solarNoon).text, '13:38');
assert.equal(Solar.formatMinutes(lisbon.sunset).text, '21:05');
assert.equal(lisbon.polar, null);

const polarDay = Solar.eventsFor(2026, 6, 21, 78, 15, 60);
assert.equal(polarDay.polar, 'day');
assert.equal(polarDay.sunrise, null);
assert.equal(polarDay.sunset, null);

const polarNight = Solar.eventsFor(2026, 12, 21, 78, 15, 60);
assert.equal(polarNight.polar, 'night');
assert.equal(polarNight.sunrise, null);
assert.equal(polarNight.sunset, null);

const path = Solar.pathForDay(2026, 6, 21, 38.7169, -9.1399, 60, 10);
assert.ok(path.length > 50, 'day path has points');
for (const point of path) {
  assert.ok(point.altitude > 0, 'day path stays above the horizon');
  assert.ok(point.azimuth >= 0 && point.azimuth < 360, 'azimuth is normalised');
}

const noonShadow = Shadow.forSun({ altitude: 45, azimuth: 180 }, 2, 1, 1, 0);
assert.ok(noonShadow, 'shadow exists above the horizon');
near(noonShadow.length, 2, 0.0001, '45° shadow length equals height');
near(noonShadow.direction, 0, 0.0001, 'south sun casts north shadow');
assert.ok(noonShadow.hull.length >= 4, 'shadow hull has corners');
assert.ok(Shadow.extent(noonShadow) >= 2, 'shadow extent covers its length');

const rotated = Shadow.forSun({ altitude: 45, azimuth: 90 }, 2, 4, 1, 90);
assert.ok(rotated, 'rotated footprint shadow exists');
near(rotated.direction, 270, 0.0001, 'east sun casts west shadow');

assert.equal(Shadow.forSun({ altitude: 0, azimuth: 180 }, 2, 1, 1, 0), null);
assert.equal(Shadow.forSun({ altitude: -10, azimuth: 180 }, 2, 1, 1, 0), null);

console.log('solar.mjs: all solar and shadow checks passed');
