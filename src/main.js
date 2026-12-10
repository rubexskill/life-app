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

let current = null; // aktuelle Heute-Ansicht (hat eigenen Timer)
function render() {
  const { tab, sub } = route();
  current?.destroy?.(); current = null;
  const scroll = screen.scrollTop;
  clear(screen);
  if (tab === 'today') { current = todayView(); screen.append(current.el); }
  else if (tab === 'planner') screen.append(plannerView(sub, go));
  else screen.append(settingsView());
  screen.scrollTop = scroll;
  tabbar.firstChild.replaceChildren(...TABS.map(([k, label, ic]) =>
    h('a', { class: `tab ${k === tab ? 'on' : ''}`, href: `#/${k}`, 'aria-current': k === tab ? 'page' : null }, h('span', { class: 'ico' }, icon(ic, 22)), label)));
}
let lastHash = location.hash;
window.addEventListener('hashchange', () => { if (lastHash.split('/')[1] !== location.hash.split('/')[1]) screen.scrollTop = 0; lastHash = location.hash; render(); });
subscribe(render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); render(); } });
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
