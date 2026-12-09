/* Timezone and coordinate helpers. Works offline; tz-lookup is bundled. */
(function (global) {
  'use strict';

  var HAS_TIME_ZONES = (function () {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: 'UTC' }).format(new Date());
      return true;
    } catch (e) {
      return false;
    }
  })();

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function utcParts(date) {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds()
    };
  }

  function parts(date, zone) {
    if (!HAS_TIME_ZONES || !zone || zone === 'UTC') {
      return utcParts(date);
    }
    try {
      var fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      var list = fmt.formatToParts(date);
      var out = {};
      for (var i = 0; i < list.length; i += 1) {
        if (list[i].type !== 'literal') {
          out[list[i].type] = list[i].value;
        }
      }
      return {
        year: parseInt(out.year, 10),
        month: parseInt(out.month, 10),
        day: parseInt(out.day, 10),
        hour: parseInt(out.hour, 10) % 24,
        minute: parseInt(out.minute, 10),
        second: parseInt(out.second, 10)
      };
    } catch (e) {
      return utcParts(date);
    }
  }

  function offsetMinutes(zone, date) {
    if (!zone || zone === 'UTC') {
      return 0;
    }
    var p = parts(date, zone);
    var asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUTC - date.getTime()) / 60000);
  }

  /* Convert a local wall-clock time in a zone (or a fixed manual offset) to UTC. */
  function localToUtc(year, month, day, hour, minute, zone, manualOffset) {
    if (manualOffset !== null && manualOffset !== undefined && isFinite(manualOffset)) {
      return new Date(Date.UTC(year, month - 1, day, hour, minute) - manualOffset * 60000);
    }
    if (!HAS_TIME_ZONES || !zone) {
      return new Date(Date.UTC(year, month - 1, day, hour, minute));
    }
    var wall = Date.UTC(year, month - 1, day, hour, minute);
    var offset = offsetMinutes(zone, new Date(wall));
    var utc = wall - offset * 60000;
    offset = offsetMinutes(zone, new Date(utc));
    return new Date(wall - offset * 60000);
  }

  function formatOffset(minutes) {
    var sign = minutes < 0 ? '-' : '+';
    var abs = Math.abs(minutes);
    return 'UTC' + sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
  }

  function zoneFor(lat, lon) {
    try {
      if (typeof global.tzlookup === 'function') {
        var zone = global.tzlookup(lat, lon);
        if (zone) {
          return zone;
        }
      }
    } catch (e) {
      /* Fall through to longitude estimate. */
    }
    return null;
  }

  function estimatedOffset(lon) {
    return Math.round(lon / 15) * 60;
  }

  function nowParts(zone) {
    return parts(new Date(), zone);
  }

  function normalizeLon(lon) {
    var value = lon;
    while (value > 180) { value -= 360; }
    while (value < -180) { value += 360; }
    return value;
  }

  function normalizeLat(lat) {
    return Math.max(-89.999, Math.min(89.999, lat));
  }

  function validCoords(lat, lon) {
    return isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  }

  global.SolGeo = {
    hasTimeZones: HAS_TIME_ZONES,
    pad: pad,
    parts: parts,
    offsetMinutes: offsetMinutes,
    localToUtc: localToUtc,
    formatOffset: formatOffset,
    zoneFor: zoneFor,
    estimatedOffset: estimatedOffset,
    nowParts: nowParts,
    normalizeLat: normalizeLat,
    normalizeLon: normalizeLon,
    validCoords: validCoords
  };
})(window);
