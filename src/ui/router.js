// Mini-Router über den URL-Hash: #/today, #/planner/arbeiten, #/settings
export const TABS = [['today', 'Heute', 'sun'], ['planner', 'Lernplaner', 'book'], ['settings', 'Einstellungen', 'gear']];
export function route() {
  const [, tab = 'today', sub = ''] = location.hash.split('/');
  return { tab: TABS.some((t) => t[0] === tab) ? tab : 'today', sub };
}
export function go(tab, sub = '') {
  const next = `#/${tab}${sub ? '/' + sub : ''}`;
  // Gleicher Hash löst kein "hashchange" aus – dann selbst neu zeichnen (Wochenpfeile, Tag wählen …)
  if (location.hash === next) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = next;
}
