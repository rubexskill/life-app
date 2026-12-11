import { h, icon, clear } from './ui/dom.js';
import { getState, subscribe, tick } from './store.js';
import { route, go, TABS } from './ui/router.js';
import { todayView } from './ui/today.js';
import { plannerView } from './ui/planner-view.js';
import { settingsView } from './ui/settings-view.js';
import { applyTheme } from './ui/theme.js';

applyTheme(getState().settings.theme);
const app = document.getElementById('app');
const screen = h('main', { id: 'screen' });
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Hauptnavigation' }, h('div', {}));
app.append(screen, tabbar);
// Echte Höhe der Tab-Leiste (inkl. Home-Leiste) messen, damit nichts darunter verschwindet
const syncBar = () => document.documentElement.style.setProperty('--tabbar-h', `${Math.max(0, tabbar.offsetHeight - parseFloat(getComputedStyle(tabbar).paddingBottom || 0))}px`);
if ('ResizeObserver' in window) new ResizeObserver(syncBar).observe(tabbar);
window.addEventListener('resize', syncBar);

// Finger auf dem Display? Dann nicht neu zeichnen (sonst verschwindet der Knopf mitten im Tippen).
let touching = false, pending = false, lastRoute = '';
const touchEnd = () => setTimeout(() => { touching = false; if (pending) { pending = false; render(); } }, 60);
document.addEventListener('touchstart', () => { touching = true; }, { passive: true, capture: true });
document.addEventListener('touchend', touchEnd, { passive: true, capture: true });
document.addEventListener('touchcancel', touchEnd, { passive: true, capture: true });
// Sicherheitsnetz: bleibt ein touchend aus, nach 1,5 s trotzdem freigeben
setInterval(() => { if (touching && pending) { touching = false; pending = false; render(); } }, 1500);

let current = null; // aktuelle Heute-Ansicht (hat eigenen Timer)
function render(force) {
  if (touching && !force) { pending = true; return; }
  const { tab, sub } = route();
  const routeKey = `${tab}/${sub}`;
  const changed = routeKey !== lastRoute; lastRoute = routeKey;
  current?.destroy?.(); current = null;
  const scroll = screen.scrollTop;
  clear(screen);
  if (tab === 'today') { current = todayView(); screen.append(current.el); }
  else if (tab === 'planner') screen.append(plannerView(sub, go));
  else screen.append(settingsView());
  screen.scrollTop = scroll;
  screen.firstChild?.classList?.toggle('enter', changed);
  tabbar.firstChild.replaceChildren(...TABS.map(([k, label, ic]) =>
    h('a', { class: `tab ${k === tab ? 'on' : ''}`, href: `#/${k}`, 'aria-current': k === tab ? 'page' : null }, h('span', { class: 'ico' }, icon(ic, 22)), label)));
}
let lastHash = location.hash;
window.addEventListener('hashchange', () => { if (lastHash.split('/')[1] !== location.hash.split('/')[1]) screen.scrollTop = 0; lastHash = location.hash; render(true); });
subscribe(() => render());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); render(true); } });
render(true);
syncBar();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
