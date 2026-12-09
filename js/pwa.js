/* Service worker registration, controlled updates, installation and diagnostics. */
(function (global) {
  'use strict';

  var listeners = [];
  var registration = null;
  var waiting = null;
  var offlineReady = false;
  var updateReady = false;
  var checking = false;
  var applying = false;
  var applyRequested = false;
  var reloading = false;
  var installPrompt = null;
  var installed = false;

  function supported() {
    return 'serviceWorker' in global.navigator &&
      (global.location.protocol === 'https:' || global.location.hostname === 'localhost' ||
        global.location.hostname === '127.0.0.1');
  }

  function isIos() {
    return /iPad|iPhone|iPod/.test(global.navigator.userAgent) && !global.MSStream;
  }

  function isStandalone() {
    return global.navigator.standalone === true ||
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches);
  }

  function status() {
    return {
      supported: supported(),
      controlled: !!(global.navigator.serviceWorker && global.navigator.serviceWorker.controller),
      online: global.navigator.onLine !== false,
      offlineReady: offlineReady,
      updateReady: updateReady,
      checking: checking,
      applying: applying,
      installAvailable: !!installPrompt,
      installed: installed || isStandalone(),
      isIos: isIos()
    };
  }

  function emit() {
    var snapshot = status();
    for (var i = 0; i < listeners.length; i += 1) {
      listeners[i](snapshot);
    }
  }

  function onChange(listener) {
    listeners.push(listener);
    listener(status());
  }

  function askCacheStatus() {
    if (!global.navigator.serviceWorker) { return; }
    var worker = global.navigator.serviceWorker.controller ||
      (registration && registration.active);
    if (worker) {
      worker.postMessage({ type: 'CACHE_STATUS' });
    }
  }

  function init() {
    if (global.navigator.serviceWorker) {
      global.navigator.serviceWorker.addEventListener('message', function (event) {
        var data = event.data || {};
        if (data.type === 'CACHE_STATUS_RESULT') {
          offlineReady = !!data.ready;
          emit();
        }
      });
    }
    global.addEventListener('online', emit);
    global.addEventListener('offline', emit);
    global.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      installPrompt = event;
      emit();
    });
    global.addEventListener('appinstalled', function () {
      installed = true;
      installPrompt = null;
      emit();
    });
    if (global.matchMedia) {
      var query = global.matchMedia('(display-mode: standalone)');
      if (query.addEventListener) {
        query.addEventListener('change', emit);
      } else if (query.addListener) {
        query.addListener(emit);
      }
    }
    if (!supported()) {
      emit();
      return;
    }
    global.navigator.serviceWorker.register('sw.js', { scope: './' }).then(function (reg) {
      registration = reg;
      if (reg.waiting && global.navigator.serviceWorker.controller) {
        waiting = reg.waiting;
        updateReady = true;
      }
      reg.addEventListener('updatefound', function () {
        var worker = reg.installing;
        if (!worker) { return; }
        worker.addEventListener('statechange', function () {
          if (worker.state === 'installed') {
            if (global.navigator.serviceWorker.controller) {
              waiting = worker;
              updateReady = true;
              emit();
            } else {
              askCacheStatus();
            }
          }
        });
      });
      global.navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!applyRequested || reloading) { return; }
        reloading = true;
        global.location.reload();
      });
      if (global.navigator.serviceWorker.controller) {
        askCacheStatus();
      } else {
        global.navigator.serviceWorker.ready.then(askCacheStatus);
      }
      emit();
    }).catch(function () {
      emit();
    });
  }

  function checkUpdates() {
    var result = { status: 'failed' };
    if (global.navigator.onLine === false) {
      result.status = 'offline';
      emit();
      return Promise.resolve(result);
    }
    if (!registration) {
      emit();
      return Promise.resolve(result);
    }
    checking = true;
    emit();
    return registration.update().then(function () {
      return new Promise(function (resolve) {
        setTimeout(function () {
          checking = false;
          if (registration.waiting) {
            waiting = registration.waiting;
            updateReady = true;
            result.status = 'available';
          } else if (registration.installing) {
            result.status = 'checking';
          } else {
            result.status = 'current';
          }
          emit();
          resolve(result);
        }, 1400);
      });
    }).catch(function () {
      checking = false;
      result.status = 'failed';
      emit();
      return result;
    });
  }

  function applyUpdate() {
    if (!waiting) {
      return Promise.resolve({ status: updateReady ? 'waiting' : 'none' });
    }
    applying = true;
    applyRequested = true;
    emit();
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return Promise.resolve({ status: 'applying' });
  }

  function promptInstall() {
    if (!installPrompt) {
      return Promise.resolve({ status: 'unavailable' });
    }
    var prompt = installPrompt;
    installPrompt = null;
    return prompt.prompt().then(function () {
      return prompt.userChoice;
    }).then(function (choice) {
      emit();
      return { status: choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed' };
    }).catch(function () {
      emit();
      return { status: 'failed' };
    });
  }

  function diagnostics(extra) {
    var lines = [
      'Sol ' + (global.SolConfig ? global.SolConfig.version : '1.0.0') +
        ' (build ' + (global.SolConfig ? global.SolConfig.build : '') + ')',
      'Browser: ' + global.navigator.userAgent,
      'Language: ' + (global.navigator.language || 'unknown'),
      'Online: ' + (global.navigator.onLine === false ? 'no' : 'yes'),
      'Service worker supported: ' + (supported() ? 'yes' : 'no'),
      'Service worker controlled: ' + (status().controlled ? 'yes' : 'no'),
      'Offline cache ready: ' + (offlineReady ? 'yes' : 'no'),
      'Installed: ' + (status().installed ? 'yes' : 'no'),
      'Theme: ' + (extra && extra.theme ? extra.theme : 'unknown')
    ];
    return lines.join('\n');
  }

  global.SolPwa = {
    init: init,
    onChange: onChange,
    status: status,
    checkUpdates: checkUpdates,
    applyUpdate: applyUpdate,
    promptInstall: promptInstall,
    diagnostics: diagnostics,
    isIos: isIos,
    isStandalone: isStandalone
  };
})(window);
