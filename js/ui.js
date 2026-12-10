/* Sol interface: location, time, shadow compass, sun path, timeline, table, settings. */
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var state;
  var currentLang;
  var currentView = 'shadow';
  var tableMode = 'events';
  var tableHourStart = 0;
  var savedPlaceId = '';
  var noticeTimer = null;
  var saveTimer = null;
  var storageWarned = false;
  var stateRaw = null;
  var externalChange = false;
  var lastFocus = null;
  var map = null;
  var mapMarker = null;
  var mapPoint = null;
  var searchToken = 0;
  var lastSearchAt = 0;
  var updateMessageKey = '';
  var leafletLoading = null;

  function $(id) { return document.getElementById(id); }
  function t(key, vars) { return SolI18n.t(key, vars); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined) { node.textContent = text; }
    return node;
  }

  function svgEl(name, attrs) {
    var node = document.createElementNS(SVG_NS, name);
    if (attrs) {
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key)) {
          node.setAttribute(key, attrs[key]);
        }
      }
    }
    return node;
  }

  function clear(node) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }

  function add(parent, child) {
    parent.appendChild(child);
    return child;
  }

  function iconUse(id) {
    var icon = svgEl('svg', { 'class': 'pwa-icon', 'aria-hidden': 'true', focusable: 'false' });
    var use = svgEl('use', { href: 'shared-icons.svg#' + id });
    use.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', 'shared-icons.svg#' + id);
    icon.appendChild(use);
    return icon;
  }

  function num(value, digits) {
    if (!isFinite(value)) { return '—'; }
    try {
      return new Intl.NumberFormat(currentLang, {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0
      }).format(value);
    } catch (e) {
      return value.toFixed(digits);
    }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function setText(id, value) {
    var node = $(id);
    if (node) { node.textContent = value; }
  }

  function setValue(id, value) {
    var node = $(id);
    if (node) { node.value = value; }
  }

  function setHidden(id, hidden) {
    var node = $(id);
    if (node) { node.hidden = !!hidden; }
  }

  function shortOffset(minutes) {
    return SolGeo.formatOffset(minutes)
      .replace(/:00$/, '')
      .replace(/([+-])0(\d)$/, '$1$2');
  }

  function placeLabel() {
    var c = state.current;
    return c.place || (num(c.lat, 4) + '°, ' + num(c.lon, 4) + '°');
  }

  function dateTimeLabel() {
    var c = state.current;
    var dp = parseDate(c.date);
    var time = currentTimeParts();
    var dateText = c.date;
    try {
      dateText = new Intl.DateTimeFormat(currentLang, {
        weekday: 'short', day: 'numeric', month: 'short'
      }).format(new Date(dp.year, dp.month - 1, dp.day));
    } catch (e) {
      dateText = c.date;
    }
    return dateText + ' · ' + pad(time.hour) + ':' + pad(time.minute);
  }

  function updateContext() {
    var time = currentTimeParts();
    var label = dateTimeLabel();
    setText('date-time-label', label);
    setText('tz-chip', shortOffset(effectiveOffset(time.hour, time.minute)));
    setText('place-name', placeLabel());
    setText('tz-label', timezoneLabel());
    setText('time-note', t('timesUseZone', { zone: timezoneLabel() }));
    var timeButton = $('open-time');
    if (timeButton) {
      timeButton.setAttribute('aria-label', t('dateTimeTitle') + ': ' + label);
    }
    var placeButton = $('open-location');
    if (placeButton) {
      placeButton.setAttribute('aria-label', t('location') + ': ' + placeLabel());
    }
    var tzButton = $('edit-tz');
    if (tzButton) {
      tzButton.setAttribute('aria-label', t('timezone') + ': ' + timezoneLabel());
      tzButton.setAttribute('title', timezoneLabel());
    }
  }

  function fieldControl(labelKey, control) {
    var label = el('label', 'field');
    label.appendChild(el('span', '', t(labelKey)));
    label.appendChild(control);
    return label;
  }

  function palette() {
    var dark = document.documentElement.getAttribute('data-theme-effective') === 'dark';
    return dark ? {
      panel: '#132131', ground: '#1b3047', ink: '#f4e9d8', muted: '#aebcc8',
      line: '#2c4054', grid: '#3a536c', accent: '#fbbf24', sky: '#7dd3fc',
      sun: '#fbbf24', sunGlow: 'rgba(251,191,36,.28)', shadow: '#020b14',
      object: '#f8fafc', objectLine: '#fbbf24', night: '#0b1520'
    } : {
      panel: '#fffdf7', ground: '#f2ead8', ink: '#1e2b36', muted: '#5d6d78',
      line: '#d8d0bf', grid: '#d9cfba', accent: '#b45309', sky: '#0e7490',
      sun: '#e8a317', sunGlow: 'rgba(232,163,23,.3)', shadow: '#1f2937',
      object: '#ffffff', objectLine: '#b45309', night: '#111827'
    };
  }

  function parseDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!match) {
      var now = new Date();
      return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    }
    return { year: parseInt(match[1], 10), month: parseInt(match[2], 10), day: parseInt(match[3], 10) };
  }

  function dateValue(parts) {
    return parts.year + '-' + pad(parts.month) + '-' + pad(parts.day);
  }

  function currentTimeParts() {
    var c = state.current;
    var minutes = Math.max(0, Math.min(1439, Math.round(c.minutes)));
    return { hour: Math.floor(minutes / 60), minute: minutes % 60, minutes: minutes };
  }

  function effectiveOffset(hour, minute) {
    var c = state.current;
    if (!c.autoTz && c.offset !== null && c.offset !== undefined) {
      return c.offset;
    }
    var zone = c.tz || SolGeo.zoneFor(c.lat, c.lon);
    if (zone && SolGeo.hasTimeZones) {
      var dp = parseDate(c.date);
      var wall = Date.UTC(dp.year, dp.month - 1, dp.day, hour, minute);
      var offset = SolGeo.offsetMinutes(zone, new Date(wall));
      offset = SolGeo.offsetMinutes(zone, new Date(wall - offset * 60000));
      return offset;
    }
    return SolGeo.estimatedOffset(c.lon);
  }

  function timezoneLabel() {
    var c = state.current;
    var hour = currentTimeParts().hour;
    var minute = currentTimeParts().minute;
    var offset = effectiveOffset(hour, minute);
    if (!c.autoTz) {
      return t('fixedOffset') + ' · ' + SolGeo.formatOffset(offset);
    }
    var zone = c.tz || SolGeo.zoneFor(c.lat, c.lon);
    if (zone) {
      return zone + ' · ' + SolGeo.formatOffset(offset);
    }
    return t('estimatedZone') + ' · ' + SolGeo.formatOffset(offset);
  }

  function compute() {
    var c = state.current;
    var dp = parseDate(c.date);
    var time = currentTimeParts();
    var offset = effectiveOffset(time.hour, time.minute);
    var noonOffset = effectiveOffset(12, 0);
    var position = SolSolar.positionAtLocal(dp.year, dp.month, dp.day, time.hour, time.minute, c.lat, c.lon, offset);
    var events = SolSolar.eventsFor(dp.year, dp.month, dp.day, c.lat, c.lon, noonOffset);
    var shadow = SolShadow.forSun(position, c.height, c.width, c.depth, c.bearing);
    return {
      dateParts: dp,
      time: time,
      offset: offset,
      noonOffset: noonOffset,
      position: position,
      events: events,
      shadow: shadow
    };
  }

  function formatEvent(minutes) {
    var value = SolSolar.formatMinutes(minutes);
    if (!value) {
      return t('noEvent');
    }
    var suffix = '';
    if (value.dayShift > 0) { suffix = ' ' + t('nextDay'); }
    if (value.dayShift < 0) { suffix = ' ' + t('previousDay'); }
    return value.text + suffix;
  }

  function formatIsoDate(iso) {
    try {
      var date = new Date(iso);
      if (isNaN(date.getTime())) { return iso; }
      return new Intl.DateTimeFormat(currentLang, {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }).format(date);
    } catch (e) {
      return iso;
    }
  }

  function setSaveStatus(key) {
    var node = $('save-status');
    if (node) {
      node.textContent = key ? t(key) : '';
    }
  }

  function scheduleSave() {
    setSaveStatus('saving');
    if (saveTimer) { clearTimeout(saveTimer); }
    saveTimer = setTimeout(saveNow, 180);
  }

  function currentRaw() {
    try {
      return global.localStorage ? global.localStorage.getItem(SolStore.KEY) : null;
    } catch (e) {
      return null;
    }
  }

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (externalChange) {
      setSaveStatus('notSaved');
      showConflict();
      return false;
    }
    var raw = currentRaw();
    if (raw !== null && raw !== stateRaw) {
      externalChange = true;
      setSaveStatus('notSaved');
      showConflict();
      return false;
    }
    var ok = SolStore.save(state);
    if (ok) {
      stateRaw = currentRaw();
      setSaveStatus('savedStatus');
    } else {
      setSaveStatus('notSaved');
      if (!storageWarned) {
        storageWarned = true;
        showError(t('storageFull'));
      }
    }
    return ok;
  }

  function notice(message) {
    var box = $('notice');
    while (box.firstChild) { box.removeChild(box.firstChild); }
    box.appendChild(document.createTextNode(message));
    box.hidden = false;
    if (noticeTimer) { clearTimeout(noticeTimer); }
    noticeTimer = setTimeout(function () {
      box.hidden = true;
    }, 3200);
  }

  function noticeAction(message, label, action) {
    var box = $('notice');
    while (box.firstChild) { box.removeChild(box.firstChild); }
    box.appendChild(document.createTextNode(message));
    var button = el('button', 'notice-action', label);
    button.type = 'button';
    button.addEventListener('click', function () {
      box.hidden = true;
      action();
    });
    box.appendChild(button);
    box.hidden = false;
    if (noticeTimer) { clearTimeout(noticeTimer); }
    noticeTimer = setTimeout(function () {
      box.hidden = true;
    }, 7000);
  }

  function showError(message, actions) {
    $('error-text').textContent = message;
    var container = $('error-actions');
    while (container.children.length > 1) {
      container.removeChild(container.lastChild);
    }
    if (actions) {
      for (var i = 0; i < actions.length; i += 1) {
        var button = el('button', 'pwa-control ' + (actions[i].className || 'pwa-control-secondary'), actions[i].label);
        button.type = 'button';
        button.addEventListener('click', actions[i].handler);
        container.appendChild(button);
      }
    }
    $('error-box').hidden = false;
  }

  function clearError() {
    $('error-box').hidden = true;
    var container = $('error-actions');
    while (container.children.length > 1) {
      container.removeChild(container.lastChild);
    }
  }

  function showConflict() {
    showError(t('conflictWarning'), [
      {
        label: t('reloadData'),
        className: 'pwa-control-secondary',
        handler: reloadData
      },
      {
        label: t('exportMyChanges'),
        className: 'pwa-control-secondary',
        handler: exportBackup
      }
    ]);
  }

  function reloadData() {
    state = SolStore.load();
    stateRaw = currentRaw();
    externalChange = false;
    storageWarned = false;
    currentLang = state.settings.language || SolI18n.detect();
    SolI18n.setLanguage(currentLang);
    applyTheme();
    SolI18n.apply(document);
    syncInputs();
    renderSavedPlaces('');
    renderReadings();
    renderAll();
    clearError();
    setSaveStatus('');
    notice(t('dataReloaded'));
  }

  function setViewportHeight() {
    document.documentElement.style.setProperty('--app-height', global.innerHeight + 'px');
  }

  function applyTheme() {
    var preference = state.settings.theme || 'system';
    var effective = preference;
    if (preference === 'system') {
      effective = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', preference);
    document.documentElement.setAttribute('data-theme-effective', effective);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', effective === 'dark' ? '#0b1520' : '#102a43');
    }
  }

  function setLanguage(lang, persist) {
    currentLang = SolI18n.setLanguage(lang);
    if (persist) {
      state.settings.language = currentLang;
      scheduleSave();
    }
    SolI18n.apply(document);
    var header = $('language');
    if (header) { header.value = currentLang; }
    var settingsSelect = $('settings-language');
    if (settingsSelect) { settingsSelect.value = currentLang; }
    renderAll();
    updateStaticLabels();
    updatePwaUi(SolPwa.status());
  }

  function updateStaticLabels() {
    $('app-version').textContent = 'Sol ' + SolConfig.version + ' · ' + SolConfig.build;
    var shadowSvg = $('shadow-svg');
    shadowSvg.setAttribute('aria-label', t('shadowCompass'));
    var pathSvg = $('path-svg');
    pathSvg.setAttribute('aria-label', t('sunPathTitle'));
    document.documentElement.setAttribute('lang', currentLang);
  }

  function syncInputs() {
    var c = state.current;
    var time = currentTimeParts();
    setValue('date', c.date);
    setValue('time-range', time.minutes);
    setValue('time-input', pad(time.hour) + ':' + pad(time.minute));
    setValue('height', c.height);
    setValue('width', c.width);
    setValue('depth', c.depth);
    setValue('bearing', c.bearing);
    var arcs = $('season-arcs');
    if (arcs) { arcs.checked = state.settings.seasonArcs !== false; }
    setHidden('delete-place', !savedPlaceId);
    setText('place-coords', num(c.lat, 4) + '°, ' + num(c.lon, 4) + '°');
    updateContext();
  }

  function renderAll() {
    var data = compute();
    updateReadouts(data);
    renderShadow(data);
    renderPath(data);
    renderTimeline(data);
    renderTable(data);
  }

  function updateReadouts(data) {
    var p = data.position;
    var s = data.shadow;
    setText('sun-azimuth', num(p.azimuth, 1) + '°');
    setText('sun-altitude', num(p.altitude, 1) + '°');
    if (s) {
      setText('shadow-length', num(s.length, s.length >= 100 ? 0 : 2) + ' ' + t('metres'));
      setText('shadow-bearing', num(s.direction, 1) + '°');
      setHidden('shadow-note', true);
      setText('shadow-note', '');
    } else {
      setText('shadow-length', '—');
      setText('shadow-bearing', '—');
      setText('shadow-note', t('sunBelowHorizon'));
      setHidden('shadow-note', false);
    }
    var labelled = { height: 'objectHeight', width: 'width', depth: 'depth', bearing: 'facingBearing' };
    for (var key in labelled) {
      if (Object.prototype.hasOwnProperty.call(labelled, key)) {
        var node = $(key);
        if (node) { node.setAttribute('aria-label', t(labelled[key])); }
      }
    }
    setText('place-coords', num(state.current.lat, 4) + '°, ' + num(state.current.lon, 4) + '°');
    updateContext();
  }

  function textNode(parent, x, y, text, attrs) {
    var node = svgEl('text', {
      x: x,
      y: y,
      'font-family': 'Arial, sans-serif',
      'font-size': 15,
      fill: palette().ink,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle'
    });
    if (attrs) {
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key)) {
          node.setAttribute(key, attrs[key]);
        }
      }
    }
    node.textContent = text;
    parent.appendChild(node);
    return node;
  }

  function renderShadow(data) {
    var svg = $('shadow-svg');
    var p = palette();
    var cx = 300;
    var cy = 300;
    var radius = 228;
    clear(svg);
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 600, height: 600, fill: p.panel }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: radius, fill: p.ground, stroke: p.line, 'stroke-width': 2 }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: radius / 3, fill: 'none', stroke: p.grid, 'stroke-width': 1, 'stroke-dasharray': '4 5' }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: (radius * 2) / 3, fill: 'none', stroke: p.grid, 'stroke-width': 1, 'stroke-dasharray': '4 5' }));

    textNode(svg, cx, cy - radius - 22, t('north'), { 'font-size': 20, 'font-weight': 700, fill: p.accent });
    textNode(svg, cx + radius + 22, cy, t('east'), { 'font-size': 18, 'font-weight': 700 });
    textNode(svg, cx, cy + radius + 22, t('south'), { 'font-size': 18, 'font-weight': 700 });
    textNode(svg, cx - radius - 22, cy, t('west'), { 'font-size': 18, 'font-weight': 700 });

    var sun = data.position;
    if (sun.altitude > 0) {
      var sunAngle = sun.azimuth * Math.PI / 180;
      var sunX = cx + Math.sin(sunAngle) * radius * 0.9;
      var sunY = cy - Math.cos(sunAngle) * radius * 0.9;
      svg.appendChild(svgEl('circle', { cx: sunX, cy: sunY, r: 20, fill: p.sunGlow }));
      svg.appendChild(svgEl('circle', { cx: sunX, cy: sunY, r: 10, fill: p.sun }));
      for (var i = 0; i < 8; i += 1) {
        var a = (i * 45) * Math.PI / 180;
        svg.appendChild(svgEl('line', {
          x1: sunX + Math.sin(a) * 15,
          y1: sunY - Math.cos(a) * 15,
          x2: sunX + Math.sin(a) * 23,
          y2: sunY - Math.cos(a) * 23,
          stroke: p.sun,
          'stroke-width': 2,
          'stroke-linecap': 'round'
        }));
      }
    }

    var shadow = data.shadow;
    if (shadow) {
      var extent = SolShadow.extent(shadow);
      var world = Math.max(extent, Math.max(state.current.width, state.current.depth) * 1.4, state.current.height * 0.55, 0.1);
      var scale = (radius * 0.84) / world;
      function mapPoint(point) {
        return [cx + point[0] * scale, cy - point[1] * scale];
      }
      var hullPoints = [];
      for (var h = 0; h < shadow.hull.length; h += 1) {
        var mapped = mapPoint(shadow.hull[h]);
        hullPoints.push(mapped[0].toFixed(1) + ',' + mapped[1].toFixed(1));
      }
      svg.appendChild(svgEl('polygon', {
        points: hullPoints.join(' '),
        fill: p.shadow,
        'fill-opacity': 0.62,
        stroke: p.shadow,
        'stroke-width': 2,
        'stroke-linejoin': 'round'
      }));
      var basePoints = [];
      for (var b = 0; b < shadow.base.length; b += 1) {
        var bp = mapPoint(shadow.base[b]);
        basePoints.push(bp[0].toFixed(1) + ',' + bp[1].toFixed(1));
      }
      svg.appendChild(svgEl('polygon', {
        points: basePoints.join(' '),
        fill: p.object,
        stroke: p.objectLine,
        'stroke-width': 2.5,
        'stroke-linejoin': 'round'
      }));
      var tip = mapPoint([shadow.dx, shadow.dy]);
      svg.appendChild(svgEl('line', {
        x1: cx, y1: cy, x2: tip[0], y2: tip[1],
        stroke: p.accent, 'stroke-width': 1.5, 'stroke-dasharray': '5 5'
      }));
      if (shadow.length > extent * 3) {
        textNode(svg, cx, 570, t('veryLongShadow'), { 'font-size': 14, fill: p.muted });
      }
    } else {
      textNode(svg, cx, cy, t('sunBelowHorizon'), { 'font-size': 16, fill: p.muted });
    }
    svg.setAttribute('aria-label', t('shadowCompass'));
  }

  function pathPoints(points, cx, cy, radius) {
    var list = [];
    for (var i = 0; i < points.length; i += 1) {
      var r = radius * (90 - points[i].altitude) / 90;
      var a = points[i].azimuth * Math.PI / 180;
      list.push([cx + Math.sin(a) * r, cy - Math.cos(a) * r]);
    }
    return list;
  }

  function polyline(points, color, width, dash) {
    var list = [];
    for (var i = 0; i < points.length; i += 1) {
      list.push(points[i][0].toFixed(1) + ',' + points[i][1].toFixed(1));
    }
    return svgEl('polyline', {
      points: list.join(' '),
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-dasharray': dash || 'none'
    });
  }

  function renderPath(data) {
    var svg = $('path-svg');
    var p = palette();
    var cx = 300;
    var cy = 300;
    var radius = 240;
    clear(svg);
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 600, height: 600, fill: p.panel }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: radius, fill: p.ground, stroke: p.line, 'stroke-width': 2 }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: radius * 2 / 3, fill: 'none', stroke: p.grid, 'stroke-width': 1, 'stroke-dasharray': '4 5' }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: radius / 3, fill: 'none', stroke: p.grid, 'stroke-width': 1, 'stroke-dasharray': '4 5' }));

    textNode(svg, cx, cy - radius - 20, t('north'), { 'font-size': 20, 'font-weight': 700, fill: p.accent });
    textNode(svg, cx + radius + 20, cy, t('east'), { 'font-size': 18, 'font-weight': 700 });
    textNode(svg, cx, cy + radius + 20, t('south'), { 'font-size': 18, 'font-weight': 700 });
    textNode(svg, cx - radius - 20, cy, t('west'), { 'font-size': 18, 'font-weight': 700 });

    var c = state.current;
    var dp = data.dateParts;
    var path = SolSolar.pathForDay(dp.year, dp.month, dp.day, c.lat, c.lon, data.noonOffset, 8);
    var currentPoints = pathPoints(path, cx, cy, radius);

    if (state.settings.seasonArcs !== false) {
      var seasons = [
        { month: 6, day: 21, color: p.sun, dash: '6 5' },
        { month: 12, day: 21, color: p.sky, dash: '6 5' },
        { month: 3, day: 20, color: p.muted, dash: '2 5' }
      ];
      for (var i = 0; i < seasons.length; i += 1) {
        var off = effectiveOffset(12, 0);
        var seasonPath = SolSolar.pathForDay(dp.year, seasons[i].month, seasons[i].day, c.lat, c.lon, off, 12);
        var seasonPoints = pathPoints(seasonPath, cx, cy, radius);
        if (seasonPoints.length) {
          svg.appendChild(polyline(seasonPoints, seasons[i].color, 1.6, seasons[i].dash));
        }
      }
    }

    if (currentPoints.length) {
      svg.appendChild(polyline(currentPoints, p.accent, 3.5, ''));
    } else {
      textNode(svg, cx, cy + 40, data.events.polar === 'day' ? t('polarDay') : t('polarNight'), {
        'font-size': 15, fill: p.muted
      });
    }

    if (data.position.altitude > 0) {
      var r = radius * (90 - data.position.altitude) / 90;
      var a = data.position.azimuth * Math.PI / 180;
      var sx = cx + Math.sin(a) * r;
      var sy = cy - Math.cos(a) * r;
      svg.appendChild(svgEl('circle', { cx: sx, cy: sy, r: 18, fill: p.sunGlow }));
      svg.appendChild(svgEl('circle', { cx: sx, cy: sy, r: 8, fill: p.sun }));
    }

    if (data.events.polar === 'day') {
      $('path-note').textContent = t('polarDay');
    } else if (data.events.polar === 'night') {
      $('path-note').textContent = t('polarNight');
    } else if (!currentPoints.length) {
      $('path-note').textContent = t('noSunToday');
    } else {
      $('path-note').textContent = t('sunAltitude') + ' ' + num(data.position.altitude, 1) + '° · ' +
        t('sunAzimuth') + ' ' + num(data.position.azimuth, 1) + '°';
    }
    svg.setAttribute('aria-label', t('sunPathTitle'));
  }

  function addSegment(bar, start, end, className) {
    var from = Math.max(0, Math.min(1440, start));
    var to = Math.max(0, Math.min(1440, end));
    if (to <= from) { return; }
    var segment = el('div', 'timeline-seg ' + className);
    segment.style.flex = '0 0 ' + ((to - from) / 14.4) + '%';
    bar.appendChild(segment);
  }

  function renderTimeline(data) {
    var bar = $('timeline-bar');
    var list = $('event-list');
    var p = palette();
    clear(bar);
    clear(list);
    var e = data.events;
    var note = $('timeline-note');

    if (e.polar === 'day') {
      addSegment(bar, 0, 1440, 'seg-day');
      note.textContent = t('polarDay');
    } else if (e.polar === 'night') {
      addSegment(bar, 0, 1440, 'seg-night');
      note.textContent = t('polarNight');
    } else {
      var goldenMorningEnd = e.goldenMorningEnd !== null ? e.goldenMorningEnd : e.sunset;
      var goldenEveningStart = e.goldenEveningStart !== null ? e.goldenEveningStart : e.sunrise;
      var blueMorningEnd = e.blueMorningEnd !== null ? e.blueMorningEnd : e.sunrise;
      var blueEveningStart = e.blueEveningStart !== null ? e.blueEveningStart : e.sunset;
      addSegment(bar, 0, e.civilDawn, 'seg-night');
      addSegment(bar, e.civilDawn, e.sunrise, 'seg-blue');
      addSegment(bar, e.sunrise, goldenMorningEnd, 'seg-golden');
      addSegment(bar, goldenMorningEnd, goldenEveningStart, 'seg-day');
      addSegment(bar, goldenEveningStart, e.sunset, 'seg-golden');
      addSegment(bar, e.sunset, e.civilDusk, 'seg-blue');
      addSegment(bar, e.civilDusk, 1440, 'seg-night');
      note.textContent = '';
    }

    var labels = $('timeline-labels');
    clear(labels);
    labels.appendChild(el('span', '', '00:00'));
    labels.appendChild(el('span', '', '06:00'));
    labels.appendChild(el('span', '', '12:00'));
    labels.appendChild(el('span', '', '18:00'));
    labels.appendChild(el('span', '', '24:00'));

    var rows = [
      [t('sunrise'), e.sunrise],
      [t('goldenMorning'), e.goldenMorningStart],
      [t('solarNoon'), e.solarNoon],
      [t('goldenEvening'), e.goldenEveningStart],
      [t('sunset'), e.sunset],
      [t('blueMorning'), e.blueMorningStart],
      [t('blueEvening'), e.blueEveningStart],
      [t('civilDawn'), e.civilDawn],
      [t('civilDusk'), e.civilDusk],
      [t('nauticalDawn'), e.nauticalDawn],
      [t('nauticalDusk'), e.nauticalDusk],
      [t('astronomicalDawn'), e.astronomicalDawn],
      [t('astronomicalDusk'), e.astronomicalDusk]
    ];
    for (var i = 0; i < rows.length; i += 1) {
      var row = el('div');
      row.appendChild(el('dt', '', rows[i][0]));
      row.appendChild(el('dd', '', formatEvent(rows[i][1])));
      list.appendChild(row);
    }
  }

  function renderTable(data) {
    var eventsBody = $('events-body');
    var hourlyBody = $('hourly-body');
    if (!eventsBody || !hourlyBody) { return; }
    clear(eventsBody);
    clear(hourlyBody);
    var e = data.events;
    var eventRows = [
      [t('sunrise'), e.sunrise],
      [t('goldenMorning'), e.goldenMorningStart],
      [t('solarNoon'), e.solarNoon],
      [t('goldenEvening'), e.goldenEveningStart],
      [t('sunset'), e.sunset],
      [t('civilDawn'), e.civilDawn],
      [t('civilDusk'), e.civilDusk],
      [t('nauticalDawn'), e.nauticalDawn],
      [t('nauticalDusk'), e.nauticalDusk],
      [t('astronomicalDawn'), e.astronomicalDawn],
      [t('astronomicalDusk'), e.astronomicalDusk]
    ];
    for (var i = 0; i < eventRows.length; i += 1) {
      var tr = el('div');
      tr.appendChild(el('dt', '', eventRows[i][0]));
      tr.appendChild(el('dd', '', formatEvent(eventRows[i][1])));
      eventsBody.appendChild(tr);
    }

    var c = state.current;
    var dp = data.dateParts;
    var start = Math.max(0, Math.min(18, tableHourStart));
    for (var hour = start; hour < start + 6 && hour < 24; hour += 1) {
      var offset = effectiveOffset(hour, 0);
      var position = SolSolar.positionAtLocal(dp.year, dp.month, dp.day, hour, 0, c.lat, c.lon, offset);
      var shadow = SolShadow.forSun(position, c.height, c.width, c.depth, c.bearing);
      var row = el('tr');
      row.appendChild(el('td', '', pad(hour) + ':00'));
      row.appendChild(el('td', '', num(position.azimuth, 1) + '°'));
      row.appendChild(el('td', '', num(position.altitude, 1) + '°'));
      row.appendChild(el('td', '', shadow ? num(shadow.length, shadow.length >= 100 ? 0 : 1) + ' ' + t('metres') : t('noShadow')));
      row.appendChild(el('td', '', shadow ? num(shadow.direction, 1) + '°' : '—'));
      hourlyBody.appendChild(row);
    }

    var eventsPanel = $('table-events-panel');
    var hourlyPanel = $('table-hourly-panel');
    if (eventsPanel) { eventsPanel.hidden = tableMode !== 'events'; }
    if (hourlyPanel) { hourlyPanel.hidden = tableMode !== 'hourly'; }
    var eventsTab = $('table-events-tab');
    var hourlyTab = $('table-hourly-tab');
    if (eventsTab) { eventsTab.setAttribute('aria-pressed', tableMode === 'events' ? 'true' : 'false'); }
    if (hourlyTab) { hourlyTab.setAttribute('aria-pressed', tableMode === 'hourly' ? 'true' : 'false'); }
    var periods = document.querySelectorAll('#hour-periods button');
    for (var p = 0; p < periods.length; p += 1) {
      var pressed = parseInt(periods[p].getAttribute('data-start'), 10) === start;
      periods[p].setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }
  }

  function applyLocation(lat, lon, place) {
    if (!SolGeo.validCoords(lat, lon)) {
      showError(t('invalidCoordinates'));
      return false;
    }
    var c = state.current;
    c.lat = SolGeo.normalizeLat(lat);
    c.lon = SolGeo.normalizeLon(lon);
    if (place && place.length) {
      c.place = place.slice(0, 120);
    } else {
      c.place = num(c.lat, 4) + '°, ' + num(c.lon, 4) + '°';
    }
    if (c.autoTz) {
      var zone = SolGeo.zoneFor(c.lat, c.lon);
      if (zone) {
        c.tz = zone;
        c.offset = null;
      } else {
        c.autoTz = false;
        c.offset = SolGeo.estimatedOffset(c.lon);
      }
    }
    savedPlaceId = '';
    syncInputs();
    renderSavedPlaces();
    renderAll();
    scheduleSave();
    clearError();
    return true;
  }

  function renderSavedPlaces(selected) {
    var select = $('saved-places');
    if (!select) { return; }
    var keep = selected !== undefined ? selected : savedPlaceId;
    clear(select);
    var none = el('option', '', t('choosePlace'));
    none.value = '';
    select.appendChild(none);
    for (var i = 0; i < state.locations.length; i += 1) {
      var option = el('option', '', state.locations[i].name);
      option.value = state.locations[i].id;
      select.appendChild(option);
    }
    select.value = keep || '';
    savedPlaceId = select.value;
    setHidden('delete-place', !savedPlaceId);
    setText('saved-note', state.locations.length ? '' : t('noSavedPlaces'));
  }

  function renderReadings() {
    var list = $('readings-list');
    if (!list) { return; }
    clear(list);
    setHidden('readings-empty', state.readings.length > 0);
    setHidden('clear-readings', state.readings.length === 0);
    for (var i = state.readings.length - 1; i >= 0; i -= 1) {
      var reading = state.readings[i];
      var item = el('li');
      var main = el('div', 'reading-main');
      var title = reading.name || reading.place || t('readingFor');
      main.appendChild(el('div', 'reading-title', title));
      var meta = el('div', 'reading-meta');
      meta.textContent = reading.date + ' ' + t('at') + ' ' + SolSolar.formatMinutes(reading.minutes).text + ' · ' +
        t('shadowLength') + ' ' + (reading.shadowLength === null ? '—' : num(reading.shadowLength, 1) + ' ' + t('metres')) +
        ' · ' + t('shadowBearing') + ' ' + (reading.shadowBearing === null ? '—' : num(reading.shadowBearing, 1) + '°');
      main.appendChild(meta);
      if (reading.note) {
        main.appendChild(el('div', 'reading-note', reading.note));
      }
      item.appendChild(main);
      var remove = el('button', 'pwa-control pwa-control-quiet pwa-icon-control');
      remove.type = 'button';
      remove.setAttribute('aria-label', t('deleteReading') + ': ' + title);
      remove.appendChild(iconUse('delete'));
      (function (id) {
        remove.addEventListener('click', function () {
          confirmDialog('deleteReading', t('confirmDeleteReading'), 'delete', function () {
            var removed = null;
            state.readings = state.readings.filter(function (r) {
              if (r.id === id) { removed = r; return false; }
              return true;
            });
            saveNow();
            openReadingsDialog();
            if (removed) {
              noticeAction(t('readingDeleted'), t('undo'), function () {
                if (state.readings.length >= SolStore.MAX_READINGS) {
                  showError(t('storageFull'));
                  return;
                }
                state.readings.push(removed);
                state.readings.sort(function (a, b) {
                  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
                });
                saveNow();
                renderReadings();
              });
            }
          });
        });
      })(reading.id);
      item.appendChild(remove);
      list.appendChild(item);
    }
  }

  function useDeviceLocation() {
    if (!global.navigator.geolocation) {
      showError(t('locationUnavailable'));
      return;
    }
    global.navigator.geolocation.getCurrentPosition(function (position) {
      applyLocation(position.coords.latitude, position.coords.longitude, '');
      notice(t('locationFound'));
    }, function (error) {
      if (error && error.code === 1) { showError(t('locationDenied')); }
      else if (error && error.code === 3) { showError(t('locationTimeout')); }
      else { showError(t('locationUnavailable')); }
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  function setNow() {
    var c = state.current;
    var parts;
    if (!c.autoTz && c.offset !== null && c.offset !== undefined) {
      var shifted = new Date(Date.now() + c.offset * 60000);
      parts = {
        year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate(),
        hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes()
      };
    } else if (c.tz) {
      parts = SolGeo.nowParts(c.tz);
    } else {
      var local = new Date();
      parts = {
        year: local.getFullYear(), month: local.getMonth() + 1, day: local.getDate(),
        hour: local.getHours(), minute: local.getMinutes()
      };
    }
    c.date = dateValue(parts);
    c.minutes = parts.hour * 60 + parts.minute;
    syncInputs();
    renderAll();
    scheduleSave();
  }

  function openLocationDialog() {
    var c = state.current;
    var body = el('div');
    body.appendChild(el('p', 'dialog-place-name', placeLabel()));
    body.appendChild(el('p', 'helper', num(c.lat, 4) + '°, ' + num(c.lon, 4) + '°'));

    var grid = el('div', 'location-grid');
    var gps = dialogButton(t('useMyLocation'), 'pwa-control-secondary', useDeviceLocation);
    gps.id = 'use-location';
    var mapButton = dialogButton(t('map'), 'pwa-control-secondary', openMap);
    mapButton.id = 'open-map';
    var searchButton = dialogButton(t('search'), 'pwa-control-secondary', openSearch);
    searchButton.id = 'open-search';
    var coordsButton = dialogButton(t('coordinates'), 'pwa-control-secondary', openCoordinates);
    coordsButton.id = 'open-coordinates';
    grid.appendChild(gps);
    grid.appendChild(mapButton);
    grid.appendChild(searchButton);
    grid.appendChild(coordsButton);
    body.appendChild(grid);

    var saved = el('div', 'saved-block');
    var label = el('label', 'field');
    label.appendChild(el('span', '', t('savedPlaces')));
    var select = document.createElement('select');
    select.id = 'saved-places';
    select.className = 'pwa-control pwa-control-secondary';
    select.addEventListener('change', function () {
      loadPlace(this.value);
    });
    label.appendChild(select);
    saved.appendChild(label);

    var actions = el('div', 'saved-actions');
    var save = dialogButton(t('savePlace'), 'pwa-control-secondary', savePlaceDialog);
    save.id = 'save-place';
    var remove = dialogButton(t('deletePlace'), 'pwa-control-danger', deletePlace);
    remove.id = 'delete-place';
    remove.hidden = !savedPlaceId;
    actions.appendChild(save);
    actions.appendChild(remove);
    saved.appendChild(actions);
    var note = el('p', 'helper');
    note.id = 'saved-note';
    saved.appendChild(note);
    body.appendChild(saved);

    openDialog('location', function (container) {
      container.appendChild(body);
    }, [dialogButton(t('close'), 'pwa-control-secondary', closeDialog)]);
    renderSavedPlaces();
    updateContext();
  }

  function openTimeDialog() {
    var c = state.current;
    var time = currentTimeParts();
    var date = document.createElement('input');
    date.type = 'date';
    date.id = 'date';
    date.className = 'pwa-control';
    date.min = '1900-01-01';
    date.max = '2100-12-31';
    date.value = c.date;
    date.addEventListener('change', function () {
      if (!SolStore.validDate(this.value)) { return; }
      state.current.date = this.value;
      syncInputs();
      renderAll();
      scheduleSave();
    });

    var range = document.createElement('input');
    range.type = 'range';
    range.id = 'time-range';
    range.min = '0';
    range.max = '1439';
    range.step = '1';
    range.value = time.minutes;
    range.setAttribute('aria-label', t('time'));
    range.addEventListener('input', function () {
      state.current.minutes = parseInt(this.value, 10) || 0;
      setValue('time-input', pad(Math.floor(state.current.minutes / 60)) + ':' + pad(state.current.minutes % 60));
      renderAll();
      scheduleSave();
    });

    var timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.id = 'time-input';
    timeInput.step = '60';
    timeInput.className = 'pwa-control';
    timeInput.value = pad(time.hour) + ':' + pad(time.minute);
    timeInput.addEventListener('change', function () {
      var match = /^(\d{1,2}):(\d{2})$/.exec(this.value);
      if (!match) { return; }
      var hour = Math.max(0, Math.min(23, parseInt(match[1], 10)));
      var minute = Math.max(0, Math.min(59, parseInt(match[2], 10)));
      state.current.minutes = hour * 60 + minute;
      setValue('time-range', state.current.minutes);
      renderAll();
      scheduleSave();
    });

    var body = el('div');
    body.appendChild(fieldControl('date', date));
    var timeField = el('div', 'field');
    timeField.appendChild(el('span', '', t('time')));
    timeField.appendChild(range);
    var row = el('div', 'time-input-row');
    row.appendChild(timeInput);
    timeField.appendChild(row);
    body.appendChild(timeField);
    var note = el('p', 'helper');
    note.id = 'time-note';
    body.appendChild(note);

    openDialog('dateTimeTitle', function (container) {
      container.appendChild(body);
    }, [
      dialogButton(t('close'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('now'), 'pwa-control-primary', setNow)
    ]);
    updateContext();
  }

  function openObjectDialog() {
    var c = state.current;
    var definitions = [
      ['height', 'objectHeight'],
      ['width', 'width'],
      ['depth', 'depth'],
      ['bearing', 'facingBearing']
    ];
    var grid = el('div', 'object-grid');
    for (var i = 0; i < definitions.length; i += 1) {
      var key = definitions[i][0];
      var input = document.createElement('input');
      input.type = 'number';
      input.id = key;
      input.className = 'pwa-control';
      input.setAttribute('inputmode', key === 'bearing' ? 'numeric' : 'decimal');
      input.step = key === 'bearing' ? '1' : '0.1';
      input.min = key === 'bearing' ? '0' : '0.01';
      input.max = key === 'bearing' ? '360' : '10000';
      input.value = c[key];
      input.setAttribute('aria-label', t(definitions[i][1]));
      (function (id) {
        input.addEventListener('input', function () {
          var value = parseFloat(this.value);
          if (!isFinite(value)) { return; }
          if (id === 'bearing') {
            value = Math.max(0, Math.min(360, value));
          } else if (value <= 0 || value > 10000) {
            return;
          }
          state.current[id] = value;
          if (id === 'bearing' && value !== parseFloat(this.value)) {
            this.value = value;
          }
          renderAll();
          scheduleSave();
          clearError();
        });
      })(key);
      var field = fieldControl(definitions[i][1], input);
      grid.appendChild(field);
    }

    var body = el('div');
    body.appendChild(grid);
    body.appendChild(el('p', 'helper', t('objectHint')));

    openDialog('objectTitle', function (container) {
      container.appendChild(body);
    }, [dialogButton(t('close'), 'pwa-control-secondary', closeDialog)]);
  }

  function openReadingsDialog() {
    var body = el('div');
    var actions = el('div', 'pwa-actions');
    var clearButton = dialogButton(t('clearReadings'), 'pwa-control-danger', clearReadings);
    clearButton.id = 'clear-readings';
    actions.appendChild(clearButton);
    body.appendChild(actions);
    var list = el('ul', 'readings-list');
    list.id = 'readings-list';
    body.appendChild(list);
    var empty = el('p', 'helper', t('noReadings'));
    empty.id = 'readings-empty';
    body.appendChild(empty);
    openDialog('savedReadings', function (container) {
      container.appendChild(body);
    }, [dialogButton(t('close'), 'pwa-control-secondary', closeDialog)]);
    renderReadings();
  }

  function switchView(view) {
    currentView = view;
    var views = { shadow: 'view-shadow', path: 'view-path', timeline: 'view-timeline', table: 'view-table' };
    var tabs = { shadow: 'tab-shadow', path: 'tab-path', timeline: 'tab-timeline', table: 'tab-table' };
    for (var key in views) {
      if (Object.prototype.hasOwnProperty.call(views, key)) {
        $(views[key]).hidden = key !== view;
        $(tabs[key]).setAttribute('aria-selected', key === view ? 'true' : 'false');
      }
    }
  }

  function openDialog(titleKey, populate, actions) {
    var overlay = $('overlay');
    var dialog = $('dialog');
    lastFocus = document.activeElement;
    $('dialog-title').textContent = t(titleKey);
    var body = $('dialog-body');
    clear(body);
    clear($('dialog-actions'));
    populate(body);
    if (actions) {
      for (var i = 0; i < actions.length; i += 1) {
        $('dialog-actions').appendChild(actions[i]);
      }
    }
    overlay.hidden = false;
    dialog.focus();
    return body;
  }

  function dialogButton(label, className, handler) {
    var button = el('button', 'pwa-control ' + (className || 'pwa-control-secondary'), label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function closeDialog() {
    $('overlay').hidden = true;
    if (map) {
      map.remove();
      map = null;
      mapMarker = null;
    }
    if (lastFocus && lastFocus.focus) {
      lastFocus.focus();
    }
  }

  function focusable() {
    var dialog = $('dialog');
    var nodes = dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    var list = [];
    for (var i = 0; i < nodes.length; i += 1) {
      if (!nodes[i].disabled && nodes[i].offsetParent !== null) {
        list.push(nodes[i]);
      }
    }
    return list;
  }

  function onDialogKeydown(event) {
    if ($('overlay').hidden) { return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDialog();
      return;
    }
    if (event.key !== 'Tab') { return; }
    var list = focusable();
    if (!list.length) { return; }
    var first = list[0];
    var last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function confirmDialog(titleKey, message, labelKey, onConfirm) {
    var body = el('div');
    body.appendChild(el('p', '', message));
    openDialog(titleKey, function (container) {
      container.appendChild(body);
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t(labelKey), 'pwa-control-danger', function () {
        closeDialog();
        onConfirm();
      })
    ]);
  }

  function promptDialog(titleKey, labelKey, value, onSave) {
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'pwa-control';
    input.value = value || '';
    input.maxLength = 120;
    input.setAttribute('aria-label', t(labelKey));
    var body = el('div');
    var label = el('label', 'field');
    label.appendChild(el('span', '', t(labelKey)));
    label.appendChild(input);
    body.appendChild(label);
    openDialog(titleKey, function (container) {
      container.appendChild(body);
      input.focus();
      input.select();
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('save'), 'pwa-control-primary', function () {
        onSave(input.value.trim());
        closeDialog();
      })
    ]);
  }

  function openSearch() {
    var input = document.createElement('input');
    input.type = 'search';
    input.className = 'pwa-control';
    input.setAttribute('data-i18n-placeholder', 'searchPlaceholder');
    input.setAttribute('placeholder', t('searchPlaceholder'));
    input.setAttribute('aria-label', t('searchPlace'));
    var button = dialogButton(t('searchButton'), 'pwa-control-primary', doSearch);
    var status = el('p', 'helper');
    var results = el('ul', 'search-results');
    var attribution = el('p', 'helper');
    attribution.appendChild(document.createTextNode(t('searchAttribution') + ' '));
    var link = document.createElement('a');
    link.href = 'https://www.openstreetmap.org/copyright';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'OpenStreetMap';
    attribution.appendChild(link);

    function doSearch() {
      var query = input.value.trim();
      if (query.length < 3) {
        status.textContent = t('searchPlaceholder');
        return;
      }
      if (global.navigator.onLine === false) {
        status.textContent = t('searchNeedsOnline');
        return;
      }
      var wait = 1100 - (Date.now() - lastSearchAt);
      if (wait > 0) {
        status.textContent = t('searching');
        setTimeout(doSearch, wait);
        return;
      }
      lastSearchAt = Date.now();
      searchToken += 1;
      var token = searchToken;
      clear(results);
      status.textContent = t('searching');
      var url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=' +
        encodeURIComponent(currentLang) + '&q=' + encodeURIComponent(query);
      var timer = setTimeout(function () {
        if (token === searchToken) {
          searchToken += 1;
          status.textContent = t('searchFailed');
        }
      }, 15000);
      fetch(url, { headers: { Accept: 'application/json' } }).then(function (response) {
        if (!response.ok) { throw new Error('http'); }
        return response.json();
      }).then(function (list) {
        clearTimeout(timer);
        if (token !== searchToken) { return; }
        if (!list || !list.length) {
          status.textContent = t('noResults');
          return;
        }
        status.textContent = '';
        for (var i = 0; i < list.length; i += 1) {
          (function (place) {
            var item = el('li');
            var choice = dialogButton(place.display_name, 'pwa-control-secondary', function () {
              applyLocation(parseFloat(place.lat), parseFloat(place.lon), place.display_name);
              closeDialog();
              notice(t('locationFound'));
            });
            item.appendChild(choice);
            results.appendChild(item);
          })(list[i]);
        }
      }).catch(function () {
        clearTimeout(timer);
        if (token !== searchToken) { return; }
        status.textContent = t('searchFailed');
      });
    }

    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        doSearch();
      }
    });
    button.addEventListener('click', doSearch);

    openDialog('searchPlace', function (container) {
      var form = el('div');
      var row = el('div', 'toolbar-row');
      var field = el('label', 'field');
      field.style.flex = '1 1 240px';
      field.appendChild(el('span', '', t('searchPlace')));
      field.appendChild(input);
      row.appendChild(field);
      row.appendChild(button);
      form.appendChild(row);
      form.appendChild(status);
      form.appendChild(results);
      form.appendChild(attribution);
      container.appendChild(form);
      input.focus();
    }, [dialogButton(t('close'), 'pwa-control-secondary', closeDialog)]);
  }

  function loadLeaflet() {
    if (global.L) { return Promise.resolve(); }
    if (leafletLoading) { return leafletLoading; }
    leafletLoading = new Promise(function (resolve, reject) {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'vendor/leaflet/leaflet.css?v=' + SolConfig.version;
      document.head.appendChild(css);
      var script = document.createElement('script');
      script.src = 'vendor/leaflet/leaflet.js?v=' + SolConfig.version;
      script.async = true;
      script.onload = function () { resolve(); };
      script.onerror = function () {
        leafletLoading = null;
        reject(new Error('leaflet'));
      };
      document.body.appendChild(script);
    });
    return leafletLoading;
  }

  function openMap() {
    var container = el('div');
    var selected = el('p', 'helper');
    var hint = el('p', 'helper', t('mapHint'));
    var online = el('p', 'helper', t('mapOnlineOnly'));
    var mapBox = el('div', 'map-picker');
    mapBox.id = 'map-picker';
    container.appendChild(hint);
    container.appendChild(online);
    container.appendChild(mapBox);
    container.appendChild(selected);
    mapPoint = [state.current.lat, state.current.lon];

    function updateSelected() {
      if (!mapPoint) { return; }
      selected.textContent = t('selectedPoint') + ': ' + num(mapPoint[0], 5) + '°, ' + num(mapPoint[1], 5) + '°';
    }

    var useButton = dialogButton(t('useThisPoint'), 'pwa-control-primary', function () {
      if (!mapPoint) { return; }
      applyLocation(mapPoint[0], mapPoint[1], '');
      closeDialog();
      notice(t('locationFound'));
    });

    openDialog('mapTitle', function (dialogBody) {
      dialogBody.appendChild(container);
      updateSelected();
      loadLeaflet().then(function () {
        if ($('overlay').hidden) { return; }
        map = global.L.map('map-picker', {
          zoomControl: true,
          attributionControl: true
        }).setView([mapPoint[0], mapPoint[1]], 13);
        global.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a> contributors'
        }).addTo(map);
        mapMarker = global.L.marker([mapPoint[0], mapPoint[1]], { draggable: true }).addTo(map);
        mapMarker.on('dragend', function () {
          var point = mapMarker.getLatLng();
          mapPoint = [point.lat, point.lng];
          updateSelected();
        });
        map.on('click', function (event) {
          mapPoint = [event.latlng.lat, event.latlng.lng];
          mapMarker.setLatLng(event.latlng);
          updateSelected();
        });
        setTimeout(function () { if (map) { map.invalidateSize(); } }, 120);
      }).catch(function () {
        selected.textContent = t('mapOnlineOnly');
      });
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      useButton
    ]);
  }

  function openCoordinates() {
    var c = state.current;
    var lat = document.createElement('input');
    lat.type = 'number';
    lat.step = '0.0001';
    lat.min = '-90';
    lat.max = '90';
    lat.value = c.lat;
    lat.className = 'pwa-control';
    lat.setAttribute('inputmode', 'decimal');
    var lon = document.createElement('input');
    lon.type = 'number';
    lon.step = '0.0001';
    lon.min = '-180';
    lon.max = '180';
    lon.value = c.lon;
    lon.className = 'pwa-control';
    lon.setAttribute('inputmode', 'decimal');
    var place = document.createElement('input');
    place.type = 'text';
    place.maxLength = 120;
    place.value = c.place || '';
    place.className = 'pwa-control';

    function field(labelKey, control) {
      var label = el('label', 'field');
      label.appendChild(el('span', '', t(labelKey)));
      label.appendChild(control);
      return label;
    }

    openDialog('coordinatesTitle', function (body) {
      body.appendChild(field('latitude', lat));
      body.appendChild(field('longitude', lon));
      body.appendChild(field('placeName', place));
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('apply'), 'pwa-control-primary', function () {
        var latValue = parseFloat(lat.value);
        var lonValue = parseFloat(lon.value);
        if (!SolGeo.validCoords(latValue, lonValue)) {
          showError(t('invalidCoordinates'));
          return;
        }
        applyLocation(latValue, lonValue, place.value.trim());
        closeDialog();
        clearError();
        notice(t('locationFound'));
      })
    ]);
  }

  function openTimezone() {
    var c = state.current;
    var auto = document.createElement('input');
    auto.type = 'checkbox';
    auto.checked = c.autoTz;
    var zoneText = el('p', 'helper');
    zoneText.textContent = (c.tz || t('estimatedZone')) + ' · ' + SolGeo.formatOffset(effectiveOffset(12, 0));
    var offset = document.createElement('input');
    offset.type = 'number';
    offset.step = '0.25';
    offset.min = '-14';
    offset.max = '14';
    offset.className = 'pwa-control';
    offset.value = (c.offset !== null && c.offset !== undefined ? c.offset : effectiveOffset(12, 0)) / 60;
    offset.disabled = auto.checked;
    auto.addEventListener('change', function () {
      offset.disabled = auto.checked;
    });

    openDialog('timezoneTitle', function (body) {
      var label = el('label', 'check-row');
      label.appendChild(auto);
      label.appendChild(el('span', '', t('useAutoTimezone')));
      body.appendChild(label);
      body.appendChild(zoneText);
      body.appendChild(el('p', 'helper', t('timezoneAutoHint')));
      var field = el('label', 'field');
      field.appendChild(el('span', '', t('utcOffsetHours')));
      field.appendChild(offset);
      body.appendChild(field);
      body.appendChild(el('p', 'helper', t('timezoneManualHint')));
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('apply'), 'pwa-control-primary', function () {
        if (auto.checked) {
          var zone = SolGeo.zoneFor(c.lat, c.lon);
          if (zone) {
            c.tz = zone;
            c.autoTz = true;
            c.offset = null;
          } else {
            c.autoTz = false;
            c.offset = SolGeo.estimatedOffset(c.lon);
          }
        } else {
          var hours = parseFloat(offset.value);
          if (!isFinite(hours) || hours < -14 || hours > 14) {
            showError(t('timezoneInvalid'));
            return;
          }
          c.autoTz = false;
          c.offset = Math.round(hours * 60);
        }
        syncInputs();
        renderAll();
        scheduleSave();
        closeDialog();
        notice(t('saved'));
      })
    ]);
  }

  function savePlaceDialog() {
    promptDialog('savePlaceTitle', 'placeName', state.current.place || '', function (name) {
      if (!name) { return; }
      var c = state.current;
      var place = {
        id: SolStore.newId('place'),
        name: name,
        lat: c.lat,
        lon: c.lon,
        tz: c.tz,
        autoTz: c.autoTz,
        offset: c.offset,
        height: c.height,
        width: c.width,
        depth: c.depth,
        bearing: c.bearing
      };
      if (state.locations.length >= SolStore.MAX_LOCATIONS) {
        showError(t('storageFull'));
        return;
      }
      state.locations.push(place);
      saveNow();
      savedPlaceId = place.id;
      setHidden('delete-place', false);
      notice(t('placeSaved'));
      setTimeout(openLocationDialog, 0);
    });
  }

  function deletePlace() {
    if (!savedPlaceId) { return; }
    confirmDialog('deletePlace', t('confirmDelete'), 'delete', function () {
      var removed = null;
      var target = savedPlaceId;
      state.locations = state.locations.filter(function (place) {
        if (place.id === target) { removed = place; return false; }
        return true;
      });
      savedPlaceId = '';
      saveNow();
      openLocationDialog();
      if (removed) {
        noticeAction(t('placeDeleted'), t('undo'), function () {
          state.locations.push(removed);
          saveNow();
          renderSavedPlaces(removed.id);
        });
      }
    });
  }

  function loadPlace(id) {
    var place = null;
    for (var i = 0; i < state.locations.length; i += 1) {
      if (state.locations[i].id === id) { place = state.locations[i]; break; }
    }
    savedPlaceId = id || '';
    setHidden('delete-place', !savedPlaceId);
    if (!place) { return; }
    var c = state.current;
    c.lat = place.lat;
    c.lon = place.lon;
    c.place = place.name;
    c.tz = place.tz;
    c.autoTz = place.autoTz;
    c.offset = place.offset;
    c.height = place.height;
    c.width = place.width;
    c.depth = place.depth;
    c.bearing = place.bearing;
    syncInputs();
    renderAll();
    scheduleSave();
    notice(t('locationFound'));
  }

  function saveReadingDialog() {
    var data = compute();
    var c = state.current;
    var name = document.createElement('input');
    name.type = 'text';
    name.maxLength = 120;
    name.className = 'pwa-control';
    var note = document.createElement('textarea');
    note.className = 'pwa-control';
    note.maxLength = 2000;
    note.rows = 3;
    var summary = el('p', 'helper');
    summary.textContent = c.date + ' ' + t('at') + ' ' + SolSolar.formatMinutes(c.minutes).text + ' · ' +
      t('shadowLength') + ' ' + (data.shadow ? num(data.shadow.length, 1) + ' ' + t('metres') : '—') + ' · ' +
      t('shadowBearing') + ' ' + (data.shadow ? num(data.shadow.direction, 1) + '°' : '—');

    function field(labelKey, control) {
      var label = el('label', 'field');
      label.appendChild(el('span', '', t(labelKey)));
      label.appendChild(control);
      return label;
    }

    openDialog('saveReading', function (body) {
      body.appendChild(summary);
      body.appendChild(field('nameOptional', name));
      body.appendChild(field('noteOptional', note));
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('save'), 'pwa-control-primary', function () {
        if (state.readings.length >= SolStore.MAX_READINGS) {
          showError(t('storageFull'));
          return;
        }
        state.readings.push({
          id: SolStore.newId('reading'),
          createdAt: new Date().toISOString(),
          name: name.value.trim(),
          place: c.place || '',
          lat: c.lat,
          lon: c.lon,
          tz: c.tz,
          offset: c.autoTz ? null : c.offset,
          date: c.date,
          minutes: c.minutes,
          height: c.height,
          width: c.width,
          depth: c.depth,
          bearing: c.bearing,
          azimuth: data.position.azimuth,
          altitude: data.position.altitude,
          shadowLength: data.shadow ? data.shadow.length : null,
          shadowBearing: data.shadow ? data.shadow.direction : null,
          note: note.value.trim()
        });
        saveNow();
        renderReadings();
        closeDialog();
        notice(t('readingSaved'));
      })
    ]);
  }

  function clearReadings() {
    if (!state.readings.length) { return; }
    confirmDialog('clearReadings', t('confirmClearReadings'), 'delete', function () {
      var removed = state.readings.slice(0);
      state.readings = [];
      saveNow();
      openReadingsDialog();
      if (removed.length) {
        noticeAction(t('readingDeleted'), t('undo'), function () {
          state.readings = removed;
          saveNow();
          renderReadings();
        });
      }
    });
  }

  function shareUrl() {
    var c = state.current;
    var payload = {
      v: 1,
      lat: c.lat,
      lon: c.lon,
      place: c.place,
      tz: c.tz,
      autoTz: c.autoTz,
      offset: c.offset,
      date: c.date,
      minutes: c.minutes,
      height: c.height,
      width: c.width,
      depth: c.depth,
      bearing: c.bearing,
      view: currentView
    };
    var json = JSON.stringify(payload);
    var encoded = global.btoa(unescape(encodeURIComponent(json)))
      .replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    return global.location.origin + global.location.pathname + '#s=' + encoded;
  }

  function openShare() {
    var url = shareUrl();
    var input = document.createElement('input');
    input.type = 'text';
    input.readOnly = true;
    input.value = url;
    input.className = 'pwa-control';
    input.setAttribute('aria-label', t('copyLink'));

    var actions = [dialogButton(t('close'), 'pwa-control-secondary', closeDialog)];
    if (global.navigator.share) {
      actions.push(dialogButton(t('share'), 'pwa-control-primary', function () {
        SolExport.shareOrCopy(url, t('shareTitle')).then(function (result) {
          if (result === 'copied') { notice(t('linkCopied')); }
          if (result === 'failed') { notice(t('shareFailed')); }
        });
      }));
    }
    actions.push(dialogButton(t('copyLink'), 'pwa-control-primary', function () {
      SolExport.copyText(url).then(function (ok) {
        notice(ok ? t('linkCopied') : t('shareFailed'));
      });
    }));

    openDialog('shareTitle', function (body) {
      body.appendChild(el('p', 'helper', t('shareHint')));
      body.appendChild(input);
      input.focus();
      input.select();
    }, actions);
  }

  function applyShareHash() {
    var hash = global.location.hash || '';
    if (hash.indexOf('#s=') !== 0) { return; }
    try {
      var raw = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      while (raw.length % 4) { raw += '='; }
      var payload = JSON.parse(decodeURIComponent(escape(global.atob(raw))));
      if (!payload || payload.v !== 1) { return; }
      if (!SolGeo.validCoords(parseFloat(payload.lat), parseFloat(payload.lon))) { return; }
      var c = state.current;
      c.lat = SolGeo.normalizeLat(parseFloat(payload.lat));
      c.lon = SolGeo.normalizeLon(parseFloat(payload.lon));
      if (typeof payload.place === 'string') { c.place = payload.place.slice(0, 120); }
      if (typeof payload.tz === 'string' || payload.tz === null) { c.tz = payload.tz; }
      if (typeof payload.autoTz === 'boolean') { c.autoTz = payload.autoTz; }
      if (payload.offset === null || isFinite(payload.offset)) { c.offset = payload.offset; }
      if (SolStore.validDate(payload.date)) { c.date = payload.date; }
      if (isFinite(payload.minutes)) { c.minutes = Math.max(0, Math.min(1439, Math.round(payload.minutes))); }
      ['height', 'width', 'depth'].forEach(function (key) {
        if (isFinite(payload[key]) && payload[key] > 0 && payload[key] <= 10000) { c[key] = payload[key]; }
      });
      if (isFinite(payload.bearing)) { c.bearing = Math.max(0, Math.min(360, payload.bearing)); }
      if (payload.view && ['shadow', 'path', 'timeline', 'table'].indexOf(payload.view) !== -1) {
        currentView = payload.view;
      }
      syncInputs();
      renderAll();
      switchView(currentView);
      scheduleSave();
      notice(t('sharedViewLoaded'));
    } catch (e) {
      /* Ignore malformed share links without touching saved state. */
    }
  }

  function exportBackup() {
    var object = SolStore.exportObject(state);
    var date = new Date();
    var filename = 'sol-backup-' + date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + '.json';
    if (SolExport.downloadJson(object, filename)) {
      if (!externalChange) {
        state.lastExport = new Date().toISOString();
        state.lastExportStamp = SolStore.stamp(state);
        saveNow();
      }
      notice(t('exportedNow'));
      updateExportStatus();
    } else {
      showError(t('exportFailed'));
    }
  }

  function updateExportStatus() {
    var target = $('settings-last-export');
    if (!target) { return; }
    if (!state.lastExport) {
      target.textContent = t('neverExported');
      return;
    }
    var text = formatIsoDate(state.lastExport);
    if (state.lastExportStamp !== SolStore.stamp(state)) {
      text += ' · ' + t('changesSinceExport');
    }
    target.textContent = text;
  }

  function readBackupFile(file) {
    if (!file) { return; }
    if (file.size > SolStore.MAX_BACKUP_BYTES) {
      showError(t('backupFileTooLarge'));
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch (e) {
        showError(t('invalidFile'));
        return;
      }
      var result = SolStore.validateBackup(parsed);
      if (!result.ok) {
        showError(result.error === 'tooLarge' ? t('invalidBackupTooLarge') : t('invalidBackup'));
        return;
      }
      showImportPreview(result.data);
    };
    reader.onerror = function () {
      showError(t('invalidFile'));
    };
    reader.readAsText(file);
  }

  function showImportPreview(data) {
    var replace = document.createElement('input');
    replace.type = 'radio';
    replace.name = 'sol-import-mode';
    replace.value = 'merge';
    replace.checked = true;
    var merge = document.createElement('input');
    merge.type = 'radio';
    merge.name = 'sol-import-mode';
    merge.value = 'replace';
    var restore = document.createElement('input');
    restore.type = 'checkbox';
    restore.checked = true;

    function countLabel(count, singularKey, pluralKey) {
      return count + ' ' + t(count === 1 ? singularKey : pluralKey);
    }

    function radioRow(input, labelKey, hintKey) {
      var wrap = el('label', 'check-row');
      wrap.appendChild(input);
      var text = el('span', '', t(labelKey));
      wrap.appendChild(text);
      var row = el('div');
      row.appendChild(wrap);
      if (hintKey) { row.appendChild(el('p', 'helper', t(hintKey))); }
      return row;
    }

    var knownLocations = {};
    var knownReadings = {};
    var duplicateCount = 0;
    state.locations.forEach(function (place) { knownLocations[place.id] = true; });
    state.readings.forEach(function (reading) { knownReadings[reading.id] = true; });
    data.locations.forEach(function (place) { if (knownLocations[place.id]) { duplicateCount += 1; } });
    data.readings.forEach(function (reading) { if (knownReadings[reading.id]) { duplicateCount += 1; } });

    openDialog('backupPreview', function (body) {
      body.appendChild(el('p', '', t('importSummary', {
        locations: countLabel(data.locations.length, 'placeSingular', 'placePlural'),
        readings: countLabel(data.readings.length, 'readingSingular', 'readingPlural')
      })));
      if (duplicateCount) {
        body.appendChild(el('p', 'helper', t('duplicateRecords', { count: duplicateCount })));
      }
      body.appendChild(radioRow(replace, 'merge', 'mergeHint'));
      body.appendChild(radioRow(merge, 'replace', 'replaceHint'));
      var restoreRow = el('label', 'check-row');
      restoreRow.appendChild(restore);
      restoreRow.appendChild(el('span', '', t('restorePreferences')));
      body.appendChild(restoreRow);
      body.appendChild(el('p', 'helper', t('restorePreferencesHint')));
    }, [
      dialogButton(t('cancel'), 'pwa-control-secondary', closeDialog),
      dialogButton(t('importAction'), 'pwa-control-primary', function () {
        var result = SolStore.merge(state, data, merge.checked, restore.checked);
        if (!result.ok) {
          showError(result.error === 'tooLarge' ? t('invalidBackupTooLarge') : t('importFailed'));
          return;
        }
        state = result.state;
        saveNow();
        if (restore.checked) {
          if (state.settings.language) {
            setLanguage(state.settings.language, false);
          }
          applyTheme();
        }
        applyTheme();
        SolI18n.apply(document);
        syncInputs();
        renderSavedPlaces('');
        renderReadings();
        renderAll();
        switchView(currentView);
        closeDialog();
        updateExportStatus();
        notice(t('importDone', {
          locations: countLabel(result.addedLocations, 'placeSingular', 'placePlural'),
          readings: countLabel(result.addedReadings, 'readingSingular', 'readingPlural')
        }));
      })
    ]);
  }

  function showDiagnostics(text) {
    var area = document.createElement('textarea');
    area.className = 'diagnostic-text';
    area.readOnly = true;
    area.value = text;
    openDialog('diagnosticsTitle', function (body) {
      body.appendChild(el('p', 'helper', t('diagnosticsSelect')));
      body.appendChild(area);
      area.focus();
      area.select();
    }, [
      dialogButton(t('copy'), 'pwa-control-primary', function () {
        SolExport.copyText(text).then(function (ok) {
          notice(ok ? t('copied') : t('copyFailed'));
        });
      }),
      dialogButton(t('close'), 'pwa-control-secondary', closeDialog)
    ]);
  }

  function copyDiagnostics() {
    var text = SolPwa.diagnostics({ theme: state.settings.theme });
    SolExport.copyText(text).then(function (ok) {
      if (ok) {
        notice(t('copied'));
      } else {
        showDiagnostics(text);
      }
    });
  }

  function updatePwaUi(status) {
    var footer = $('offline-status');
    if (footer) {
      var text = (status.online ? t('online') : t('offline')) + ' · ' +
        (status.offlineReady ? t('offlineReady') : t('offlineNotReady'));
      if (status.updateReady) {
        text += ' · ' + t('updateApp');
      }
      footer.textContent = text;
      footer.className = status.online ? '' : 'offline';
      if (status.offlineReady) { footer.className += ' ready'; }
    }

    var installStatus = $('settings-install-status');
    if (installStatus) {
      if (status.installed) {
        installStatus.textContent = t('installedApp');
      } else if (status.isIos) {
        installStatus.textContent = t('installIos');
      } else if (status.installAvailable) {
        installStatus.textContent = t('installApp');
      } else {
        installStatus.textContent = t('installUnavailable');
      }
    }
    var installButton = $('settings-install');
    if (installButton) {
      installButton.disabled = status.installed || !status.installAvailable;
    }
    var offlineStatus = $('settings-offline-status');
    if (offlineStatus) {
      offlineStatus.textContent = (status.online ? t('online') : t('offline')) + ' · ' +
        (status.offlineReady ? t('offlineReady') : t('offlineNotReady'));
    }
    var updateStatus = $('settings-update-status');
    if (updateStatus) {
      if (status.checking) {
        updateStatus.textContent = t('checking');
      } else if (status.applying) {
        updateStatus.textContent = t('applyingUpdate');
      } else if (updateMessageKey) {
        updateStatus.textContent = t(updateMessageKey);
      } else if (status.updateReady) {
        updateStatus.textContent = t('updateAvailable');
      } else {
        updateStatus.textContent = '';
      }
    }
    var updateButton = $('settings-update');
    if (updateButton) {
      updateButton.hidden = !status.updateReady;
    }
    var checkButton = $('settings-check');
    if (checkButton) {
      checkButton.disabled = status.checking || status.applying;
    }
  }

  function checkForUpdates() {
    updateMessageKey = 'checking';
    SolPwa.checkUpdates().then(function (result) {
      if (result.status === 'available') { updateMessageKey = 'updateAvailable'; }
      else if (result.status === 'current') { updateMessageKey = 'upToDate'; }
      else if (result.status === 'offline') { updateMessageKey = 'updateOffline'; }
      else { updateMessageKey = 'updateFailed'; }
      updatePwaUi(SolPwa.status());
    });
  }

  function openSettings() {
    var body = el('div');

    function section(titleKey) {
      var sec = el('section', 'settings-section');
      sec.appendChild(el('h3', '', t(titleKey)));
      body.appendChild(sec);
      return sec;
    }

    function button(labelKey, className, handler) {
      var btn = el('button', 'pwa-control ' + className, t(labelKey));
      btn.type = 'button';
      btn.addEventListener('click', handler);
      return btn;
    }

    var languageSection = section('languageSection');
    var language = document.createElement('select');
    language.id = 'settings-language';
    language.className = 'pwa-control pwa-control-secondary';
    language.setAttribute('aria-label', t('language') + ': ' + t('languageName'));
    var en = el('option', '', '🇬🇧');
    en.value = 'en';
    var pt = el('option', '', '🇵🇹');
    pt.value = 'pt-PT';
    language.appendChild(en);
    language.appendChild(pt);
    language.value = currentLang;
    language.addEventListener('change', function () {
      setLanguage(language.value, true);
      closeDialog();
      openSettings();
    });
    languageSection.appendChild(language);

    var appearance = section('appearance');
    var theme = document.createElement('select');
    theme.className = 'pwa-control pwa-control-secondary';
    theme.setAttribute('aria-label', t('theme'));
    [['light', 'themeLight'], ['dark', 'themeDark'], ['system', 'themeSystem']].forEach(function (item) {
      var option = el('option', '', t(item[1]));
      option.value = item[0];
      theme.appendChild(option);
    });
    theme.value = state.settings.theme || 'system';
    theme.addEventListener('change', function () {
      state.settings.theme = theme.value;
      applyTheme();
      scheduleSave();
      renderAll();
    });
    var themeRow = el('label', 'setting-row');
    themeRow.appendChild(el('span', '', t('theme')));
    themeRow.appendChild(theme);
    appearance.appendChild(themeRow);

    var data = section('dataBackups');
    var exportButton = button('exportBackup', 'pwa-control-primary', exportBackup);
    exportButton.id = 'settings-export';
    data.appendChild(exportButton);
    var importButton = button('importBackup', 'pwa-control-secondary', function () {
      $('backup-file').click();
    });
    importButton.id = 'settings-import';
    data.appendChild(importButton);
    var lastExport = el('p', 'helper');
    lastExport.id = 'settings-last-export';
    data.appendChild(lastExport);

    var install = section('installOffline');
    var installStatus = el('p', 'helper');
    installStatus.id = 'settings-install-status';
    install.appendChild(installStatus);
    var installButton = button('installApp', 'pwa-control-secondary', function () {
      SolPwa.promptInstall().then(function (result) {
        if (result.status !== 'accepted' && result.status !== 'dismissed') {
          notice(SolPwa.isIos() ? t('installIos') : t('installUnavailable'));
        }
      });
    });
    installButton.id = 'settings-install';
    install.appendChild(installButton);
    var offline = el('p', 'helper');
    offline.id = 'settings-offline-status';
    install.appendChild(offline);

    var updates = section('updates');
    var updateStatus = el('p', 'helper');
    updateStatus.id = 'settings-update-status';
    updates.appendChild(updateStatus);
    var checkButton = button('checkUpdates', 'pwa-control-secondary', checkForUpdates);
    checkButton.id = 'settings-check';
    updates.appendChild(checkButton);
    var updateButton = button('updateApp', 'pwa-control-primary', function () {
      updateMessageKey = 'applyingUpdate';
      SolPwa.applyUpdate().then(function (result) {
        if (result.status === 'none') {
          updateMessageKey = 'upToDate';
          updatePwaUi(SolPwa.status());
        }
      });
    });
    updateButton.id = 'settings-update';
    updates.appendChild(updateButton);

    var help = section('helpPrivacy');
    help.appendChild(el('p', '', t('helpText')));
    help.appendChild(el('p', '', t('privacyText')));
    help.appendChild(el('p', 'helper', t('diagnosticsHint')));
    help.appendChild(button('diagnostics', 'pwa-control-secondary', copyDiagnostics));

    var version = el('p', 'version');
    version.id = 'settings-version';
    version.textContent = 'Sol ' + SolConfig.version + ' · ' + SolConfig.build;
    body.appendChild(version);

    openDialog('settingsTitle', function (container) {
      container.appendChild(body);
    }, []);
    updateExportStatus();
    updatePwaUi(SolPwa.status());
  }

  function exportSvg(svgId, kind) {
    var svg = $(svgId);
    var date = new Date();
    var stamp = date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      '-' + pad(date.getHours()) + pad(date.getMinutes());
    var base = 'sol-' + kind + '-' + stamp;
    var background = palette().panel;
    var promise;
    if (kind === 'pdf') {
      promise = SolExport.downloadPdf(svg, base + '.pdf', t('appTitle'), background);
    } else {
      promise = SolExport.downloadPng(svg, base + '.png', background);
    }
    promise.then(function () {
      notice(t('exportedNow'));
    }).catch(function () {
      showError(t('exportFailed'));
    });
  }

  function bind() {
    $('settings').addEventListener('click', openSettings);
    $('language').addEventListener('change', function () {
      setLanguage(this.value, true);
    });
    $('open-location').addEventListener('click', openLocationDialog);
    $('open-readings').addEventListener('click', openReadingsDialog);
    $('open-time').addEventListener('click', openTimeDialog);
    $('open-object').addEventListener('click', openObjectDialog);
    $('edit-tz').addEventListener('click', openTimezone);
    $('now').addEventListener('click', setNow);
    $('season-arcs').addEventListener('change', function () {
      state.settings.seasonArcs = this.checked;
      renderAll();
      scheduleSave();
    });

    $('table-events-tab').addEventListener('click', function () {
      tableMode = 'events';
      renderAll();
    });
    $('table-hourly-tab').addEventListener('click', function () {
      tableMode = 'hourly';
      renderAll();
    });
    var periods = document.querySelectorAll('#hour-periods button');
    for (var p = 0; p < periods.length; p += 1) {
      periods[p].addEventListener('click', function () {
        tableHourStart = parseInt(this.getAttribute('data-start'), 10) || 0;
        tableMode = 'hourly';
        renderAll();
      });
    }

    var tabs = document.querySelectorAll('.view-tabs button');
    for (var i = 0; i < tabs.length; i += 1) {
      tabs[i].addEventListener('click', function () {
        switchView(this.getAttribute('data-view'));
      });
    }

    $('save-reading').addEventListener('click', saveReadingDialog);
    $('export-png').addEventListener('click', function () { exportSvg('shadow-svg', 'png'); });
    $('export-pdf').addEventListener('click', function () { exportSvg('shadow-svg', 'pdf'); });
    $('export-path-png').addEventListener('click', function () { exportSvg('path-svg', 'png'); });
    $('export-path-pdf').addEventListener('click', function () { exportSvg('path-svg', 'pdf'); });
    $('share').addEventListener('click', openShare);
    $('backup-file').addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      readBackupFile(file);
    });
    $('dialog-close').addEventListener('click', closeDialog);
    $('overlay').addEventListener('click', function (event) {
      if (event.target === this) { closeDialog(); }
    });
    document.addEventListener('keydown', onDialogKeydown);
    $('error-dismiss').addEventListener('click', clearError);
    global.addEventListener('beforeunload', saveNow);
    global.addEventListener('pagehide', saveNow);
    global.addEventListener('resize', setViewportHeight);
    global.addEventListener('orientationchange', setViewportHeight);
    if (global.visualViewport && global.visualViewport.addEventListener) {
      global.visualViewport.addEventListener('resize', setViewportHeight);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        saveNow();
      }
    });
    global.addEventListener('storage', function (event) {
      if (event.key === SolStore.KEY && event.newValue !== stateRaw) {
        externalChange = true;
        setSaveStatus('notSaved');
        showConflict();
      }
    });

    if (global.matchMedia) {
      var media = global.matchMedia('(prefers-color-scheme: dark)');
      var onSchemeChange = function () {
        if (state.settings.theme === 'system') {
          applyTheme();
          renderAll();
        }
      };
      if (media.addEventListener) {
        media.addEventListener('change', onSchemeChange);
      } else if (media.addListener) {
        media.addListener(onSchemeChange);
      }
    }
  }

  function init() {
    setViewportHeight();
    state = SolStore.load();
    stateRaw = currentRaw();
    currentLang = state.settings.language || SolI18n.detect();
    SolI18n.setLanguage(currentLang);
    applyTheme();
    SolI18n.apply(document);
    tableHourStart = Math.floor(currentTimeParts().minutes / 360) * 6;
    bind();
    syncInputs();
    renderSavedPlaces('');
    renderReadings();
    renderAll();
    switchView(currentView);
    updateStaticLabels();
    SolPwa.init();
    SolPwa.onChange(updatePwaUi);
    updatePwaUi(SolPwa.status());
    applyShareHash();
    if (state.loadError) {
      showError(t('storageUnavailable'));
    }
    if (!global.localStorage) {
      showError(t('storageUnavailable'));
    }
    var lastCheck = 0;
    try { lastCheck = parseInt(global.sessionStorage.getItem('sol.lastUpdateCheck') || '0', 10) || 0; } catch (e) { lastCheck = 0; }
    if (Date.now() - lastCheck > 6 * 60 * 60 * 1000 && global.navigator.onLine !== false) {
      try { global.sessionStorage.setItem('sol.lastUpdateCheck', String(Date.now())); } catch (e) { /* ignore */ }
      setTimeout(function () {
        SolPwa.checkUpdates();
      }, 3000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
