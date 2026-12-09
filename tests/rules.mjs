import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

function walk(dir, list = []) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(rel, list);
    } else {
      list.push(rel);
    }
  }
  return list;
}

const scripts = walk('js').filter((file) => file.endsWith('.js')).concat(['sw.js']);
for (const file of scripts) {
  new vm.Script(read(file), { filename: file });
}

const forbidden = [
  [/\?\./, 'optional chaining'],
  [/\?\?/, 'nullish coalescing'],
  [/\.at\s*\(/, 'Array.prototype.at'],
  [/replaceAll\s*\(/, 'String.prototype.replaceAll'],
  [/Object\.fromEntries/, 'Object.fromEntries'],
  [/\.text\s*\(\s*\)/, 'File.text()'],
  [/replaceChildren\s*\(/, 'replaceChildren'],
  [/showModal\s*\(/, 'dialog.showModal'],
  [/structuredClone\s*\(/, 'structuredClone']
];
for (const file of scripts) {
  const text = read(file);
  for (const [pattern, label] of forbidden) {
    assert.equal(pattern.test(text), false, file + ' uses ' + label);
  }
}

const manifest = JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.start_url, './');
assert.equal(manifest.scope, './');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest has icons');
for (const icon of manifest.icons) {
  assert.ok(exists(icon.src), 'manifest icon exists: ' + icon.src);
}

const config = read('js/config.js');
const html = read('index.html');
const sw = read('sw.js');
const version = /version:\s*'([^']+)'/.exec(config)[1];
assert.equal(/data-version="([^"]+)"/.exec(html)[1], version, 'HTML data-version matches config');
assert.equal(/var VERSION = '([^']+)'/.exec(sw)[1], version, 'service worker VERSION matches config');
assert.ok(html.includes('v=' + version), 'HTML asset queries use the version');
assert.ok(sw.includes("var CACHE = 'sol-' + VERSION"), 'cache name is versioned');

const assetBlock = /var ASSETS = \[([\s\S]*?)\];/.exec(sw);
assert.ok(assetBlock, 'service worker asset list found');
const assets = [...assetBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
assert.ok(assets.length >= 20, 'service worker precaches the shell');
for (const asset of assets) {
  assert.ok(exists(asset), 'precached asset exists: ' + asset);
}

const deployFiles = read('deploy-files.txt').split(/\r?\n/).filter(Boolean);
for (const file of deployFiles) {
  assert.ok(exists(file), 'deploy file exists: ' + file);
}
for (const required of ['index.html', 'sw.js', 'manifest.webmanifest', 'js/ui.js']) {
  assert.ok(deployFiles.includes(required), 'deploy list includes ' + required);
}

const languageSandbox = { window: { navigator: { languages: ['en'] } } };
vm.createContext(languageSandbox);
vm.runInContext(read('js/i18n.js'), languageSandbox);
const catalogs = languageSandbox.window.SolI18n.catalogs;
const englishKeys = Object.keys(catalogs.en).sort();
const portugueseKeys = Object.keys(catalogs['pt-PT']).sort();
assert.deepEqual(englishKeys, portugueseKeys, 'English and Portuguese catalogues have the same keys');
const usedKeys = new Set();
for (const match of html.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g)) {
  usedKeys.add(match[1]);
}
const ui = read('js/ui.js');
for (const match of ui.matchAll(/\bt\('([^']+)'/g)) {
  usedKeys.add(match[1]);
}
for (const key of usedKeys) {
  assert.ok(catalogs.en[key] !== undefined, 'used translation key exists: ' + key);
  assert.ok(catalogs['pt-PT'][key] !== undefined, 'used key has a Portuguese translation: ' + key);
}

const store = read('js/store.js');
assert.ok(store.includes("'basecentral-sol'"), 'backup application id is stable');
assert.ok(/var SCHEMA = 1;/.test(store), 'backup schema is stable');
assert.ok(store.includes('MAX_LOCATIONS'), 'saved places are bounded');
assert.ok(store.includes('MAX_READINGS'), 'readings are bounded');

for (const file of ['assets/helper.ttf', 'assets/helper-LICENSE.txt', 'vendor/tz-lookup.js',
  'vendor/leaflet/leaflet.js', 'shared-controls.css', 'shared-icons.svg', 'shared-chevron.svg']) {
  assert.ok(exists(file), 'required local asset exists: ' + file);
}

assert.ok(html.includes('shared-icons.svg#settings'), 'header uses the shared Settings gear');
assert.ok(html.includes('id="language"'), 'header has the language control');

console.log('rules.mjs: all syntax, asset, version and policy checks passed');
