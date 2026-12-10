// Erzeugt die App-Icons (PNG) aus einem SVG. Aufruf: node tools/make-icons.mjs
import { createRequire } from 'node:module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
import { writeFileSync } from 'node:fs';
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<rect width="512" height="512" fill="#0d0e0a"/>
<g transform="translate(256 256) scale(${pad}) translate(-256 -256)">
<circle cx="256" cy="256" r="132" fill="none" stroke="#2a2d22" stroke-width="44"/>
<path d="M256 124 A132 132 0 1 1 124 256" fill="none" stroke="#c6f25a" stroke-width="44" stroke-linecap="round"/>
<circle cx="256" cy="256" r="30" fill="#c6f25a"/>
</g></svg>`;
const b = await chromium.launch();
for (const [name, size, pad] of [['icon-512', 512, 1], ['icon-192', 192, 1], ['apple-touch-icon', 180, 1], ['icon-maskable-512', 512, 0.78]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg(pad)}`);
  writeFileSync(`icons/${name}.png`, await p.screenshot());
}
writeFileSync('icons/icon.svg', svg(1));
await b.close();
