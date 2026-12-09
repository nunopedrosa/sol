/* Solar position and events. NOAA solar calculator, valid for 1900-2100. */
(function (global) {
  'use strict';

  var DEG = Math.PI / 180;
  var RAD = 180 / Math.PI;

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function norm360(value) {
    var v = value % 360;
    return v < 0 ? v + 360 : v;
  }

  function sinDeg(value) { return Math.sin(value * DEG); }
  function cosDeg(value) { return Math.cos(value * DEG); }
  function tanDeg(value) { return Math.tan(value * DEG); }
  function asinDeg(value) { return Math.asin(clamp(value, -1, 1)) * RAD; }
  function acosDeg(value) { return Math.acos(clamp(value, -1, 1)) * RAD; }

  function julianDay(date) {
    return date.getTime() / 86400000 + 2440587.5;
  }

  /* Sun position for a UTC Date. Azimuth: 0 = north, clockwise. Altitude: degrees. */
  function position(date, lat, lon) {
    var jd = julianDay(date);
    var t = (jd - 2451545.0) / 36525;

    var meanLong = norm360(280.46646 + t * (36000.76983 + t * 0.0003032));
    var meanAnom = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    var eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);

    var centre = sinDeg(meanAnom) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
      sinDeg(2 * meanAnom) * (0.019993 - 0.000101 * t) +
      sinDeg(3 * meanAnom) * 0.000289;

    var trueLong = meanLong + centre;
    var omega = 125.04 - 1934.136 * t;
    var appLong = trueLong - 0.00569 - 0.00478 * sinDeg(omega);

    var meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
    var obliquity = meanObliquity + 0.00256 * cosDeg(omega);
    var declination = asinDeg(sinDeg(obliquity) * sinDeg(appLong));

    var y = Math.pow(tanDeg(obliquity / 2), 2);
    var eqTime = 4 * RAD * (
      y * sinDeg(2 * meanLong) -
      2 * eccentricity * sinDeg(meanAnom) +
      4 * eccentricity * y * sinDeg(meanAnom) * cosDeg(2 * meanLong) -
      0.5 * y * y * sinDeg(4 * meanLong) -
      1.25 * eccentricity * eccentricity * sinDeg(2 * meanAnom)
    );

    var utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() +
      date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000;
    var trueSolarTime = utcMinutes + eqTime + 4 * lon;
    trueSolarTime = ((trueSolarTime % 1440) + 1440) % 1440;
    var hourAngle = trueSolarTime / 4 - 180;

    var phi = lat;
    var east = -cosDeg(declination) * sinDeg(hourAngle);
    var north = sinDeg(declination) * cosDeg(phi) - cosDeg(declination) * sinDeg(phi) * cosDeg(hourAngle);
    var up = sinDeg(phi) * sinDeg(declination) + cosDeg(phi) * cosDeg(declination) * cosDeg(hourAngle);

    return {
      azimuth: norm360(Math.atan2(east, north) * RAD),
      altitude: asinDeg(up),
      declination: declination,
      eqTime: eqTime,
      hourAngle: hourAngle
    };
  }

  function positionAtLocal(year, month, day, hour, minute, lat, lon, offsetMinutes) {
    var utc = Date.UTC(year, month - 1, day, hour, minute) - offsetMinutes * 60000;
    return position(new Date(utc), lat, lon);
  }

  function crossing(altitude, lat, declination, solarNoon) {
    var cosH = (sinDeg(altitude) - sinDeg(lat) * sinDeg(declination)) /
      (cosDeg(lat) * cosDeg(declination));
    if (cosH > 1) {
      return { never: true, always: false, rise: null, set: null };
    }
    if (cosH < -1) {
      return { never: false, always: true, rise: null, set: null };
    }
    var ha = acosDeg(cosH);
    return { never: false, always: false, rise: solarNoon - 4 * ha, set: solarNoon + 4 * ha };
  }

  function eventsFor(year, month, day, lat, lon, offsetMinutes) {
    var localNoonUtc = new Date(Date.UTC(year, month - 1, day, 12) - offsetMinutes * 60000);
    var noon = position(localNoonUtc, lat, lon);
    var declination = noon.declination;
    var eqTime = noon.eqTime;
    var solarNoon = 720 - eqTime - 4 * lon + offsetMinutes;

    var sunrise = crossing(-0.833, lat, declination, solarNoon);
    var civil = crossing(-6, lat, declination, solarNoon);
    var nautical = crossing(-12, lat, declination, solarNoon);
    var astronomical = crossing(-18, lat, declination, solarNoon);
    var blue = crossing(-4, lat, declination, solarNoon);
    var golden = crossing(6, lat, declination, solarNoon);

    var polar = null;
    if (sunrise.never) { polar = 'night'; }
    if (sunrise.always) { polar = 'day'; }

    function rise(c) { return c.never || c.always ? null : c.rise; }
    function set(c) { return c.never || c.always ? null : c.set; }

    return {
      declination: declination,
      eqTime: eqTime,
      solarNoon: solarNoon,
      polar: polar,
      sunrise: rise(sunrise),
      sunset: set(sunrise),
      civilDawn: rise(civil),
      civilDusk: set(civil),
      nauticalDawn: rise(nautical),
      nauticalDusk: set(nautical),
      astronomicalDawn: rise(astronomical),
      astronomicalDusk: set(astronomical),
      blueMorningStart: rise(civil),
      blueMorningEnd: rise(blue),
      goldenMorningStart: rise(sunrise),
      goldenMorningEnd: rise(golden),
      goldenEveningStart: set(golden),
      goldenEveningEnd: set(sunrise),
      blueEveningStart: set(blue),
      blueEveningEnd: set(civil)
    };
  }

  function pathForDay(year, month, day, lat, lon, offsetMinutes, stepMinutes) {
    var step = stepMinutes || 10;
    var points = [];
    for (var minute = 0; minute < 1440; minute += step) {
      var p = positionAtLocal(year, month, day, Math.floor(minute / 60), minute % 60, lat, lon, offsetMinutes);
      if (p.altitude > 0) {
        points.push({ minutes: minute, azimuth: p.azimuth, altitude: p.altitude });
      }
    }
    return points;
  }

  function formatMinutes(minutes) {
    if (minutes === null || minutes === undefined || !isFinite(minutes)) {
      return null;
    }
    var dayShift = Math.floor(minutes / 1440);
    var value = ((minutes % 1440) + 1440) % 1440;
    var hour = Math.floor(value / 60);
    var minute = Math.round(value % 60);
    if (minute === 60) {
      minute = 0;
      hour += 1;
    }
    if (hour === 24) {
      hour = 0;
      dayShift += 1;
    }
    return {
      text: (hour < 10 ? '0' : '') + hour + ':' + (minute < 10 ? '0' : '') + minute,
      dayShift: dayShift
    };
  }

  var Solar = {
    position: position,
    positionAtLocal: positionAtLocal,
    eventsFor: eventsFor,
    pathForDay: pathForDay,
    formatMinutes: formatMinutes,
    norm360: norm360
  };

  global.SolSolar = Solar;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Solar;
  }
})(typeof window !== 'undefined' ? window : this);
