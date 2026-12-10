// Mini-Router über den URL-Hash: #/today, #/planner/arbeiten, #/settings
export const TABS = [['today', 'Heute', 'sun'], ['planner', 'Lernplaner', 'book'], ['settings', 'Einstellungen', 'gear']];
export function route() {
  const [, tab = 'today', sub = ''] = location.hash.split('/');
  return { tab: TABS.some((t) => t[0] === tab) ? tab : 'today', sub };
}
export function go(tab, sub = '') {
  location.hash = `#/${tab}${sub ? '/' + sub : ''}`;
}
