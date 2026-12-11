// Touch-Prüfung: tippt jeden Knopf, Tab, jedes Formular und jeden Dialog auf iPhone-Größe an.
// Aufruf: node tools/touch-audit.mjs   (startet selbst einen lokalen Server; braucht Playwright, z. B. global installiert)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const require = createRequire(process.env.PW_DIR || '/opt/node22/lib/node_modules/');
const { chromium, devices } = require('playwright');
const PORT = 8123, URL = `http://localhost:${PORT}/index.html`;
const srv = spawn('node', ['tools/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
writeFileSync('/tmp/audit-big.pdf', Buffer.from('%PDF-1.4 test'));

const issues = []; const log = []; const consoleErrors = [];
const note = (kind, where, msg) => { issues.push({ kind, where, msg }); };
const dev = devices['iPhone 15 Pro'];
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...dev, colorScheme: 'dark', locale: 'de-DE', serviceWorkers: 'block', acceptDownloads: true });
await ctx.addInitScript(`{const R=Date; const off=new R('2026-12-11T14:00:00').getTime()-R.now(); class D extends R{constructor(...a){a.length?super(...a):super(R.now()+off)} static now(){return R.now()+off}} globalThis.Date=D;}`);
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
await page.goto(URL); await page.waitForSelector('.tab');

// ---------- Beispieldaten ----------
await page.evaluate(async () => {
  const c = await import('/src/core/index.js'); const { update } = await import('/src/store.js');
  update((s) => {
    for (const [subject, day, start] of [['Mathe', 1, 480], ['Englisch', 1, 540], ['Bio', 2, 480], ['Mathe', 5, 480], ['Deutsch', 5, 540]]) { c.ensureSubject(s, subject); s.timetable.push({ id: c.uid('t'), day, start, end: start + 45, subject, room: '' }); }
    s.events.push({ id: 'ev', title: 'Hockeyspiel', date: '2026-12-12', start: 15 * 60, end: 17 * 60, repeat: null });
    s.homework.push({ id: 'h1', subject: 'Deutsch', title: 'Gedicht', due: '2026-12-14', minutes: 30, done: false });
    c.ensureSubject(s, 'Wirtschaft');
    s.exams.find((e) => e.subject === 'Wirtschaft').topics = ['Marktformen', 'Preisbildung'];
    s.lessonLogs.push({ id: 'l1', subject: 'Bio', date: '2026-12-11', text: 'Zelle', understood: false });
    s.topics.push({ id: 'tp', subject: 'Bio', title: 'Zelle', date: '2026-12-11', logId: 'l1' });
    c.addMistake(s, { subject: 'Mathe', question: '3/4+1/8', answer: '7/8' }, '2026-12-11');
    s.exams.push(c.newExam({ subject: 'Mathe', kind: 'Test', date: '2026-12-09', topics: ['x'] })); // vorbei → "Note?"
    s.onboarding.freeSet = false;
  });
});
await page.waitForTimeout(400);

// ---------- Prüf-Helfer ----------
const VIEW = dev.viewport;
async function hitAudit(where, rootSel = 'body') {
  const res = await page.evaluate(({ rootSel }) => {
    const root = document.querySelector(rootSel); if (!root) return { small: [], covered: [] };
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary';
    const small = [], covered = [];
    for (const el of root.querySelectorAll(sel)) {
      if (el.closest('[hidden]') || el.hidden) continue;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.type === 'file') continue;
      const name = (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.type || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      if (el.closest('.fab') === null) { /* ruhig warten, bis Animationen durch sind */ }
      let r = el.getBoundingClientRect();
      if (el.type === 'checkbox') { const l = el.closest('label'); if (l) r = l.getBoundingClientRect(); }
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5 || (el.matches('button, a') && r.width < 43.5)) small.push(`${name} (${Math.round(r.width)}×${Math.round(r.height)})`);
      const cx = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), cy = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
      const hit = document.elementFromPoint(cx, cy);
      const ok = hit && (el === hit || el.contains(hit) || hit.contains(el) || (hit.closest('label') && hit.closest('label') === el.closest('label')));
      if (!ok) covered.push(`${name} ← verdeckt von <${hit?.tagName.toLowerCase()}> in ${(hit?.closest('[class]:not(svg):not(path)')?.className || '?')} @${Math.round(cx)},${Math.round(cy)} (Knopf ${Math.round(r.left)}–${Math.round(r.right)} × ${Math.round(r.top)}–${Math.round(r.bottom)})`);
    }
    return { small, covered };
  }, { rootSel });
  for (const s of res.small) note('klein', where, s);
  for (const s of res.covered) note('verdeckt', where, s);
}
/** Nach dem Schließen darf keine unsichtbare Ebene Klicks abfangen. */
async function noStrayLayer(where) {
  const r = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if ((cs.position === 'fixed') && cs.pointerEvents !== 'none') {
        const b = el.getBoundingClientRect();
        if (b.width * b.height > innerWidth * innerHeight * 0.2 && !el.matches('#app')) out.push(`${el.tagName.toLowerCase()}.${el.className} ${Math.round(b.width)}×${Math.round(b.height)}`);
      }
    }
    return out;
  });
  for (const s of r) note('Ebene', where, `große feste Ebene fängt Klicks ab: ${s}`);
}
async function tap(where, target, opts = {}) {
  const loc = typeof target === 'string' ? page.locator(target).first() : target.first();
  try { await loc.tap({ timeout: opts.timeout || 4000 }); await page.waitForTimeout(opts.wait ?? 250); return true; }
  catch (e) { note('Tap', where, `${String(target)} → ${String(e.message).split('\n')[0]}`); return false; }
}
async function closeSheetByBackdrop(where) {
  // außerhalb des Sheets tippen (oben im Backdrop)
  try { await page.touchscreen.tap(VIEW.width / 2, 30); await page.waitForTimeout(450); } catch {}
  const n = await page.locator('.backdrop').count();
  if (n) note('Tap', where, 'Sheet lässt sich nicht per Tippen daneben schließen'); 
  return !n;
}
async function openClose(where, openFn, { fill } = {}) {
  const tabIdx = await page.evaluate(() => [...document.querySelectorAll('.tab')].findIndex((t) => t.classList.contains('on')));
  const chipBefore = await page.evaluate(() => document.querySelector('.chip.on')?.textContent || '');
  await openFn();
  await page.waitForSelector('.sheet', { timeout: 3000 }).catch(() => note('Tap', where, 'Sheet öffnet nicht'));
  await page.waitForTimeout(450);
  await hitAudit(`${where} (Sheet)`, '.sheet');
  if (fill) await fill();
  await closeSheetByBackdrop(where);
  await noStrayLayer(`${where} nach Schließen`);
  // danach muss ein Tab sofort reagieren
  await tap(`${where}: Tab nach Schließen`, `.tab >> nth=${Math.max(tabIdx, 0)}`, { wait: 150 }); // gleicher Tab wie vorher: muss sofort reagieren
  if (chipBefore && chipBefore !== 'Plan' && !(await page.locator('.chip.on', { hasText: chipBefore }).count())) await tap(`${where}: Chip zurück`, page.locator('.chip', { hasText: new RegExp('^' + chipBefore + '$') }));
}
const goTab = async (i) => tap('Tab ' + i, `.tab >> nth=${i}`, { wait: 350 });

// ================= HEUTE =================
await goTab(0);
await hitAudit('Heute'); await noStrayLayer('Heute');
await page.evaluate(() => document.getElementById('screen').scrollTo(0, 99999)); await page.waitForTimeout(200);
await hitAudit('Heute (unten)'); // unterstes Element darf nicht unter der Tab-Leiste liegen
const lastBottom = await page.evaluate(() => { const s = document.getElementById('screen'); const last = [...s.querySelectorAll('button,a')].filter((e) => e.offsetParent).pop(); const t = document.querySelector('.tabbar').getBoundingClientRect(); return last ? Math.round(t.top - last.getBoundingClientRect().bottom) : 999; });
if (lastBottom < 0) note('verdeckt', 'Heute unten', `letztes Element liegt ${-lastBottom}px unter der Tab-Leiste`);
await page.evaluate(() => document.getElementById('screen').scrollTo(0, 0));

await tap('Heute: Später (Willkommen)', page.locator('.welcome .btn', { hasText: 'Später' }));
for (const step of ['Stundenplan eintragen', 'Freizeit festlegen']) { await goTab(0); await page.evaluate(() => (location.hash = '#/today')); }
await openClose('Heute: Was tun?', () => tap('Was tun?', page.locator('.hero .btn', { hasText: 'Was tun?' })));
await openClose('Heute: Stoff erfassen', () => tap('Stoff erfassen', page.locator('.btnrow .btn', { hasText: 'Stoff erfassen' })));
await openClose('Heute: Lernplan einfügen (Hinweiszeile)', () => tap('Lernplan einfügen', page.locator('.row .btn', { hasText: 'Lernplan einfügen' })));
// Kacheln
const tiles = await page.locator('.tile').count();
for (let i = 0; i < tiles; i++) await openClose(`Heute: Kachel ${i + 1}`, () => tap('Kachel', page.locator('.tile').nth(i)));
await openClose('Heute: Block-Zeile', () => tap('Block-Zeile', page.locator('.list .row').first()));

// Start → läuft → Noch X Minuten → Fertig
await tap('Heute: Start', page.locator('.hero .btn.big'));
await page.waitForSelector('.ringwrap', { timeout: 3000 }).catch(() => note('Tap', 'Heute', 'Start startet keinen Timer'));
await hitAudit('Heute (läuft)');
await tap('Heute: Noch X Minuten', page.locator('.btn', { hasText: 'Noch X Minuten' }));
await hitAudit('Noch X Minuten (Sheet)', '.sheet');
await tap('Heute: +10 Min', page.locator('.sheet .btn', { hasText: '+10 Min' }));
if (await page.locator('.backdrop').count()) note('Tap', 'Noch X Minuten', 'Sheet bleibt nach Auswahl offen');
await tap('Heute: Fertig', page.locator('.hero .btn', { hasText: 'Fertig' }));
await noStrayLayer('Heute nach Fertig');
// Toast darf nichts blockieren
await tap('Heute: Tab während Toast', '.tab >> nth=1', { wait: 100 });
await goTab(0);

// ---------- Nachträglich eintragen ("Hab schon angefangen um …" / "Hab trotzdem gelernt") ----------
await page.evaluate(async () => {
  const c = await import('/src/core/index.js'); const { update } = await import('/src/store.js');
  update((s) => {
    for (const [id, start] of [['rm1', 10 * 60], ['rm2', 11 * 60]]) s.blocks.push({ id, date: '2026-12-11', start, end: start + 45, minutes: 45, status: 'missed', type: 'basics', subject: 'Bio', title: 'Verpasst ' + id, fixed: true, source: 'import', topics: ['Zelle'], ref: {} });
  }, { plan: false });
});
await goTab(0); await page.waitForTimeout(300);
const stat = (id) => page.evaluate(async (id) => (await import('/src/store.js')).getState().blocks.find((b) => b.id === id)?.status, id);
await tap('Retro: verpasste Zeile', page.locator('.list .row', { hasText: 'Verpasst rm1' }));
await page.waitForSelector('.sheet', { timeout: 3000 }).catch(() => note('Tap', 'Retro', 'Block-Dialog öffnet nicht'));
await hitAudit('Retro: Block-Dialog', '.sheet');
await tap('Retro: Hab trotzdem gelernt', page.locator('.sheet .btn', { hasText: 'Hab trotzdem gelernt' }));
await page.waitForTimeout(450);
await hitAudit('Retro: Gelernt-Sheet', '.sheet');
await tap('Retro: Eintragen', page.locator('.sheet .btn.primary'));
if ((await stat('rm1')) !== 'done') note('Tap', 'Retro: Hab trotzdem gelernt', 'Block wurde nicht als erledigt eingetragen');
await noStrayLayer('Retro nach Eintragen');
await tap('Retro: verpasste Zeile 2', page.locator('.list .row', { hasText: 'Verpasst rm2' }));
await tap('Retro: Hab schon angefangen', page.locator('.sheet .btn', { hasText: 'Hab schon angefangen um' }));
await page.waitForTimeout(450);
await hitAudit('Retro: Start-Sheet', '.sheet');
await tap('Retro: So eintragen', page.locator('.sheet .btn.primary'));
if ((await stat('rm2')) !== 'done') note('Tap', 'Retro: Hab schon angefangen', 'Block (schon vorbei) zählt nicht als gelernt');
await noStrayLayer('Retro nach Start-Eintrag');
await tap('Retro: Tab danach', '.tab >> nth=1', { wait: 200 }); await goTab(0);

// ================= LERNPLANER =================
await goTab(1);
const chips = ['Plan', 'Arbeiten', 'Stoff', 'Aufgaben', 'Fehler', 'Stundenplan'];
for (const c of chips) {
  await tap(`Chip ${c}`, page.locator('.chip', { hasText: new RegExp('^' + c + '$') }));
  await page.waitForTimeout(100);
  const on = await page.locator('.chip.on').innerText().catch(() => '');
  if (on.trim() !== c) note('Tap', `Chip ${c}`, `Tipp wechselt Bereich nicht (aktiv: ${on})`);
  await hitAudit(`Lernplaner · ${c}`);
}
// Plan: Wochenpfeile + Tage müssen wirklich umschalten
await tap('Chip Plan', page.locator('.chip', { hasText: /^Plan$/ }));
const weekLabel = () => page.locator('.head .eyebrow').nth(1).innerText();
const w0 = await weekLabel(); await tap('Plan: Nächste Woche', '[aria-label="Nächste Woche"]'); const w1 = await weekLabel();
if (w0 === w1) note('Tap', 'Plan: Nächste Woche', 'Pfeil ändert die Woche nicht (kein Neuzeichnen)');
await tap('Plan: Vorherige Woche', '[aria-label="Vorherige Woche"]'); 
const d0 = await page.locator('.wd.on').innerText(); await tap('Plan: Tag Sa', page.locator('.wd').nth(5)); const d1 = await page.locator('.wd.on').innerText();
if (d0 === d1) note('Tap', 'Plan: Tag wählen', 'Tippen auf einen Wochentag wählt ihn nicht aus (kein Neuzeichnen)');
await openClose('Plan: Termin', () => tap('Termin', page.locator('.btn', { hasText: 'Termin' })));
await tap('Plan: Tag Fr', page.locator('.wd').nth(4));
await openClose('Plan: Block-Zeile', () => tap('Block', page.locator('.list .row:not(.done)').last()));
// Arbeiten
await tap('Chip Arbeiten', page.locator('.chip', { hasText: /^Arbeiten$/ }));
const cards = await page.locator('.card').count();
for (let i = 0; i < Math.min(cards, 6); i++) await openClose(`Arbeiten: Karte ${i + 1}`, () => tap('Karte', page.locator('.card').nth(i)));
await openClose('Arbeiten: FAB', () => tap('FAB', '.fab'));
// Prüfungsformular komplett
await tap('Arbeiten: Karte öffnen', page.locator('.card', { hasText: 'Wirtschaft' }));
await page.waitForSelector('.sheet', { timeout: 3000 }).catch(() => note('Tap', 'Formular', 'Sheet öffnet nicht (' + page.url() + ')')); await page.waitForTimeout(450);
await hitAudit('Prüfungsformular', '.sheet');
for (const t of ['Test', 'Klausur']) await tap(`Form: Art ${t}`, page.locator('.sheet .seg button', { hasText: new RegExp('^' + t + '$') }));
await tap('Form: Selbst festlegen', page.locator('.sheet .seg button', { hasText: 'Selbst festlegen' }));
await tap('Form: Standard', page.locator('.sheet .seg button', { hasText: /^Standard$/ }));
await tap('Form: Termin offen', page.locator('.sheet .check-line'));
await tap('Form: Termin offen aus', page.locator('.sheet .check-line'));
const fc = page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null);
await tap('Form: Datei hochladen', page.locator('.sheet .photo').first(), { wait: 100 });
const ch = await fc; if (!ch) note('Tap', 'Form: Datei hochladen', 'Dateiauswahl öffnet nicht'); else { await ch.setFiles('/tmp/audit-big.pdf'); await page.waitForTimeout(600); }
await tap('Form: Lernplan einfügen', page.locator('.sheet .btn', { hasText: 'Lernplan' }));
await page.waitForTimeout(500);
await hitAudit('Lernplan-Dialog', '.sheet');
await page.fill('.sheet textarea', 'Mi 16.12. 16:00–16:45 Block 1 · Test (45 Min)', { timeout: 3000 }).catch(() => note('Tap', 'Form: Lernplan einfügen', 'Lernplan-Dialog öffnet nicht: ' + issues.slice(-3).map((i) => i.where + ' ' + i.msg).join(' | '))); await page.waitForTimeout(200);
await tap('Dialog: Eintragen', page.locator('.sheet .btn.primary'));
await noStrayLayer('nach Lernplan eintragen');
// Stoff
await tap('Chip Stoff', page.locator('.chip', { hasText: /^Stoff$/ }));
await openClose('Stoff: Fach', () => tap('Fach', page.locator('.list .row').first()));
await openClose('Stoff: FAB', () => tap('FAB', '.fab'));
// Aufgaben
await tap('Chip Aufgaben', page.locator('.chip', { hasText: /^Aufgaben$/ }));
await tap('Aufgaben: Haken', page.locator('.row [aria-label="Erledigt"]'));
await tap('Aufgaben: Wieder öffnen', page.locator('.row [aria-label="Wieder öffnen"]'));
await openClose('Aufgaben: Zeile', () => tap('Zeile', page.locator('.row .grow').first()));
await openClose('Aufgaben: FAB', () => tap('FAB', '.fab'));
// Fehler
await tap('Chip Fehler', page.locator('.chip', { hasText: /^Fehler$/ }));
await tap('Fehler: Üben', page.locator('.row .btn', { hasText: 'Üben' }));
await page.waitForSelector('.sheet', { timeout: 2000 }).catch(() => note('Tap', 'Fehler: Üben', 'Üben-Dialog öffnet nicht'));
await tap('Üben: Lösung zeigen', page.locator('.sheet .btn', { hasText: 'Lösung zeigen' })); await tap('Üben: Gewusst', page.locator('.sheet .btn', { hasText: /^Gewusst$/ })); await tap('Üben: Fertig', page.locator('.sheet .btn', { hasText: 'Fertig' }));
await closeSheetByBackdrop('Üben');
await openClose('Fehler: FAB', () => tap('FAB', '.fab'));
// Stundenplan
await tap('Chip Stundenplan', page.locator('.chip', { hasText: /^Stundenplan$/ }));
await openClose('Stundenplan: + Stunde', () => tap('+ Stunde', page.locator('.btn', { hasText: 'Stunde' })));
await openClose('Stundenplan: Zeile', () => tap('Zeile', page.locator('.list .row').first()));
const fc2 = page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null);
await tap('Stundenplan: ICS importieren', page.locator('.btn', { hasText: 'Kalenderdatei' }), { wait: 100 });
if (!(await fc2)) note('Tap', 'Stundenplan: ICS', 'Dateiauswahl öffnet nicht');

// ================= EINSTELLUNGEN =================
await goTab(2);
await hitAudit('Einstellungen'); await page.evaluate(() => document.getElementById('screen').scrollTo(0, 99999)); await page.waitForTimeout(200); await hitAudit('Einstellungen (unten)'); await page.evaluate(() => document.getElementById('screen').scrollTo(0, 0));
const nRows = await page.locator('#screen button.row').count();
for (let i = 0; i < nRows; i++) {
  const label = (await page.locator('#screen button.row').nth(i).innerText()).split('\n')[0];
  if (/Backup|löschen|Mitteilungen/.test(label)) continue;
  await page.evaluate(() => document.getElementById('screen').scrollTo(0, 0));
  await openClose(`Einstellungen: ${label}`, () => tap(label, page.locator('#screen button.row').nth(i)));
  await goTab(2);
}
for (const t of ['Hell', 'Dunkel', 'Automatisch']) await tap(`Modus ${t}`, page.locator('.seg button', { hasText: t }));
const dl = page.waitForEvent('download', { timeout: 6000 }).catch(() => null);
await tap('Backup speichern', page.locator('#screen button.row', { hasText: 'Backup speichern' }), { wait: 100 }); if (!(await dl)) note('Tap', 'Backup speichern', 'kein Download ausgelöst');
const fc3 = page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null);
await tap('Backup einspielen', page.locator('#screen button.row', { hasText: 'Backup einspielen' }), { wait: 100 }); if (!(await fc3)) note('Tap', 'Backup einspielen', 'Dateiauswahl öffnet nicht');
await page.evaluate(() => (location.hash = '#/today')); await page.waitForTimeout(300);
await noStrayLayer('Ende');

console.log(JSON.stringify({ issues, consoleErrors }, null, 1));
await browser.close(); srv.kill();
