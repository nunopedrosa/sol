/* Local-first state, saved places, readings and backup validation. */
(function (global) {
  'use strict';

  var KEY = 'sol.state.v1';
  var MAX_LOCATIONS = 100;
  var MAX_READINGS = 500;
  var MAX_NAME = 120;
  var MAX_NOTE = 2000;
  var MAX_BACKUP_BYTES = 2 * 1024 * 1024;
  var APP_ID = 'basecentral-sol';
  var SCHEMA = 1;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function todayString() {
    var now = new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  function nowMinutes() {
    var now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function defaults() {
    var initial = null;
    try {
      if (global.SolGeo) {
        initial = global.SolGeo.nowParts('Europe/Lisbon');
      }
    } catch (e) {
      initial = null;
    }
    return {
      schema: SCHEMA,
      settings: {
        language: null,
        theme: 'system',
        seasonArcs: true
      },
      current: {
        lat: 38.7169,
        lon: -9.1399,
        place: 'Lisbon, Portugal',
        tz: 'Europe/Lisbon',
        autoTz: true,
        offset: null,
        date: initial ? initial.year + '-' + pad(initial.month) + '-' + pad(initial.day) : todayString(),
        minutes: initial ? initial.hour * 60 + initial.minute : nowMinutes(),
        height: 2,
        width: 1,
        depth: 1,
        bearing: 0
      },
      locations: [],
      readings: [],
      lastExport: null,
      lastExportStamp: null
    };
  }

  function num(value, fallback) {
    var n = typeof value === 'number' ? value : parseFloat(value);
    return isFinite(n) ? n : fallback;
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function validPlace(item) {
    return item && typeof item.id === 'string' && item.id.length > 0 &&
      typeof item.name === 'string' && item.name.length > 0 && item.name.length <= MAX_NAME &&
      global.SolGeo.validCoords(num(item.lat, NaN), num(item.lon, NaN)) &&
      (item.tz === null || typeof item.tz === 'string') &&
      (item.offset === null || item.offset === undefined || isFinite(item.offset)) &&
      isFinite(item.height) && item.height > 0 && item.height <= 10000 &&
      isFinite(item.width) && item.width > 0 && item.width <= 10000 &&
      isFinite(item.depth) && item.depth > 0 && item.depth <= 10000 &&
      isFinite(item.bearing) && item.bearing >= 0 && item.bearing <= 360;
  }

  function normalizePlace(item) {
    return {
      id: String(item.id),
      name: String(item.name).slice(0, MAX_NAME),
      lat: num(item.lat, 0),
      lon: num(item.lon, 0),
      tz: item.tz || null,
      autoTz: item.autoTz !== false,
      offset: item.offset === null || item.offset === undefined ? null : num(item.offset, null),
      height: num(item.height, 2),
      width: num(item.width, 1),
      depth: num(item.depth, 1),
      bearing: clamp(num(item.bearing, 0), 0, 360)
    };
  }

  function validReading(item) {
    return item && typeof item.id === 'string' && item.id.length > 0 &&
      typeof item.createdAt === 'string' &&
      typeof item.place === 'string' && item.place.length <= MAX_NAME &&
      global.SolGeo.validCoords(num(item.lat, NaN), num(item.lon, NaN)) &&
      validDate(item.date) &&
      isFinite(item.minutes) && item.minutes >= 0 && item.minutes < 1440 &&
      isFinite(item.height) && item.height > 0 && item.height <= 10000 &&
      isFinite(item.width) && item.width > 0 && item.width <= 10000 &&
      isFinite(item.depth) && item.depth > 0 && item.depth <= 10000 &&
      isFinite(item.bearing) && item.bearing >= 0 && item.bearing <= 360 &&
      isFinite(item.azimuth) && isFinite(item.altitude) &&
      (item.shadowLength === null || isFinite(item.shadowLength)) &&
      (item.shadowBearing === null || isFinite(item.shadowBearing)) &&
      (item.note === undefined || (typeof item.note === 'string' && item.note.length <= MAX_NOTE));
  }

  function normalizeReading(item) {
    return {
      id: String(item.id),
      createdAt: String(item.createdAt),
      name: typeof item.name === 'string' ? item.name.slice(0, MAX_NAME) : '',
      place: String(item.place).slice(0, MAX_NAME),
      lat: num(item.lat, 0),
      lon: num(item.lon, 0),
      tz: item.tz || null,
      offset: item.offset === null || item.offset === undefined ? null : num(item.offset, null),
      date: item.date,
      minutes: clamp(num(item.minutes, 720), 0, 1439),
      height: num(item.height, 2),
      width: num(item.width, 1),
      depth: num(item.depth, 1),
      bearing: clamp(num(item.bearing, 0), 0, 360),
      azimuth: num(item.azimuth, 0),
      altitude: num(item.altitude, 0),
      shadowLength: item.shadowLength === null || item.shadowLength === undefined ? null : num(item.shadowLength, null),
      shadowBearing: item.shadowBearing === null || item.shadowBearing === undefined ? null : num(item.shadowBearing, null),
      note: typeof item.note === 'string' ? item.note.slice(0, MAX_NOTE) : ''
    };
  }

  function normalizeState(raw) {
    var base = defaults();
    if (!raw || typeof raw !== 'object') {
      return base;
    }
    if (raw.settings && typeof raw.settings === 'object') {
      var lang = raw.settings.language;
      if (lang === 'en' || lang === 'pt-PT' || lang === null) {
        base.settings.language = lang;
      }
      var theme = raw.settings.theme;
      if (theme === 'light' || theme === 'dark' || theme === 'system') {
        base.settings.theme = theme;
      }
      if (typeof raw.settings.seasonArcs === 'boolean') {
        base.settings.seasonArcs = raw.settings.seasonArcs;
      }
    }
    if (raw.current && typeof raw.current === 'object') {
      var c = raw.current;
      if (global.SolGeo.validCoords(num(c.lat, NaN), num(c.lon, NaN))) {
        base.current.lat = num(c.lat, base.current.lat);
        base.current.lon = num(c.lon, base.current.lon);
      }
      if (typeof c.place === 'string' && c.place.length <= MAX_NAME) {
        base.current.place = c.place;
      }
      if (typeof c.tz === 'string' || c.tz === null) {
        base.current.tz = c.tz;
      }
      if (typeof c.autoTz === 'boolean') {
        base.current.autoTz = c.autoTz;
      }
      if (c.offset === null || c.offset === undefined || isFinite(c.offset)) {
        base.current.offset = c.offset === null || c.offset === undefined ? null : num(c.offset, null);
      }
      if (validDate(c.date)) {
        base.current.date = c.date;
      }
      if (isFinite(c.minutes)) {
        base.current.minutes = clamp(Math.round(c.minutes), 0, 1439);
      }
      if (isFinite(c.height) && c.height > 0 && c.height <= 10000) {
        base.current.height = num(c.height, base.current.height);
      }
      if (isFinite(c.width) && c.width > 0 && c.width <= 10000) {
        base.current.width = num(c.width, base.current.width);
      }
      if (isFinite(c.depth) && c.depth > 0 && c.depth <= 10000) {
        base.current.depth = num(c.depth, base.current.depth);
      }
      if (isFinite(c.bearing)) {
        base.current.bearing = clamp(num(c.bearing, 0), 0, 360);
      }
    }
    if (Array.isArray(raw.locations)) {
      base.locations = raw.locations.filter(validPlace).slice(0, MAX_LOCATIONS).map(normalizePlace);
    }
    if (Array.isArray(raw.readings)) {
      base.readings = raw.readings.filter(validReading).slice(-MAX_READINGS).map(normalizeReading);
    }
    if (typeof raw.lastExport === 'string') {
      base.lastExport = raw.lastExport;
    }
    if (typeof raw.lastExportStamp === 'string') {
      base.lastExportStamp = raw.lastExportStamp;
    }
    return base;
  }

  function load() {
    var state;
    try {
      var text = global.localStorage ? global.localStorage.getItem(KEY) : null;
      state = text ? normalizeState(JSON.parse(text)) : defaults();
    } catch (e) {
      state = defaults();
      state.loadError = true;
    }
    return state;
  }

  function save(state) {
    if (!global.localStorage) {
      return false;
    }
    try {
      global.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function hash(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i += 1) {
      h = ((h << 5) + h + text.charCodeAt(i)) & 0x7fffffff;
    }
    return String(h) + ':' + text.length;
  }

  function stamp(state) {
    return hash(JSON.stringify({
      settings: state.settings,
      locations: state.locations,
      readings: state.readings
    }));
  }

  function exportObject(state) {
    return {
      app: APP_ID,
      schema: SCHEMA,
      version: global.SolConfig ? global.SolConfig.version : '1.0.0',
      exportedAt: new Date().toISOString(),
      settings: {
        language: state.settings.language,
        theme: state.settings.theme,
        seasonArcs: state.settings.seasonArcs !== false
      },
      current: state.current,
      locations: state.locations,
      readings: state.readings
    };
  }

  function validateBackup(raw) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'notObject' };
    }
    if (raw.app !== APP_ID) {
      return { ok: false, error: 'wrongApp' };
    }
    if (raw.schema !== SCHEMA) {
      return { ok: false, error: 'wrongSchema' };
    }
    if (!Array.isArray(raw.locations) || !Array.isArray(raw.readings)) {
      return { ok: false, error: 'missingArrays' };
    }
    if (raw.locations.length > MAX_LOCATIONS || raw.readings.length > MAX_READINGS) {
      return { ok: false, error: 'tooLarge' };
    }
    var locations = [];
    var readings = [];
    var i;
    for (i = 0; i < raw.locations.length; i += 1) {
      if (!validPlace(raw.locations[i])) {
        return { ok: false, error: 'invalidLocation' };
      }
      locations.push(normalizePlace(raw.locations[i]));
    }
    for (i = 0; i < raw.readings.length; i += 1) {
      if (!validReading(raw.readings[i])) {
        return { ok: false, error: 'invalidReading' };
      }
      readings.push(normalizeReading(raw.readings[i]));
    }
    var settings = null;
    if (raw.settings && typeof raw.settings === 'object') {
      var language = raw.settings.language;
      var theme = raw.settings.theme;
      if ((language === 'en' || language === 'pt-PT' || language === null) &&
        (theme === 'light' || theme === 'dark' || theme === 'system')) {
        settings = {
          language: language,
          theme: theme,
          seasonArcs: raw.settings.seasonArcs !== false
        };
      }
    }
    var current = null;
    if (raw.current && typeof raw.current === 'object' &&
      global.SolGeo.validCoords(num(raw.current.lat, NaN), num(raw.current.lon, NaN))) {
      current = raw.current;
    }
    return {
      ok: true,
      data: {
        settings: settings,
        current: current,
        locations: locations,
        readings: readings
      }
    };
  }

  function merge(state, data, replace, restorePreferences) {
    var next = JSON.parse(JSON.stringify(state));
    if (replace) {
      next.locations = data.locations.slice(0);
      next.readings = data.readings.slice(0);
    } else {
      var knownLocations = {};
      var knownReadings = {};
      var i;
      for (i = 0; i < next.locations.length; i += 1) { knownLocations[next.locations[i].id] = true; }
      for (i = 0; i < next.readings.length; i += 1) { knownReadings[next.readings[i].id] = true; }
      for (i = 0; i < data.locations.length; i += 1) {
        if (!knownLocations[data.locations[i].id]) {
          next.locations.push(data.locations[i]);
          knownLocations[data.locations[i].id] = true;
        }
      }
      for (i = 0; i < data.readings.length; i += 1) {
        if (!knownReadings[data.readings[i].id]) {
          next.readings.push(data.readings[i]);
          knownReadings[data.readings[i].id] = true;
        }
      }
    }
    if (next.locations.length > MAX_LOCATIONS || next.readings.length > MAX_READINGS) {
      return { ok: false, error: 'tooLarge' };
    }
    if (restorePreferences && data.settings) {
      next.settings.language = data.settings.language;
      next.settings.theme = data.settings.theme;
      next.settings.seasonArcs = data.settings.seasonArcs !== false;
    }
    if (restorePreferences && data.current) {
      var c = data.current;
      next.current = normalizeState({ current: c }).current;
    }
    next.readings.sort(function (a, b) {
      return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
    });
    return {
      ok: true,
      state: next,
      addedLocations: replace ? data.locations.length : next.locations.length - state.locations.length,
      addedReadings: replace ? data.readings.length : next.readings.length - state.readings.length
    };
  }

  function newId(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  global.SolStore = {
    KEY: KEY,
    MAX_LOCATIONS: MAX_LOCATIONS,
    MAX_READINGS: MAX_READINGS,
    MAX_BACKUP_BYTES: MAX_BACKUP_BYTES,
    defaults: defaults,
    load: load,
    save: save,
    stamp: stamp,
    exportObject: exportObject,
    validateBackup: validateBackup,
    merge: merge,
    newId: newId,
    validDate: validDate
  };
})(window);
