import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

test('Service Worker kennt alle Dateien unter src/ (sonst fehlt etwas offline)', () => {
  const sw = readFileSync('sw.js', 'utf8');
  for (const f of walk('src')) assert.ok(sw.includes(`'${f}'`), `${f} fehlt in sw.js`);
});
test('Kern enthält keinen Browser-Code (für die spätere Swift-Übernahme)', () => {
  for (const f of walk('src/core')) {
    const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/\b(document|window|localStorage|indexedDB|navigator)\b/.test(src), `${f} nutzt Browser-APIs`);
  }
});
test('Manifest ist gültig und alle Icons existieren', () => {
  const m = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  for (const i of m.icons) assert.ok(statSync(i.src).size > 500, i.src);
});
