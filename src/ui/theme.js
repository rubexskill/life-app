// Hell/Dunkel: "auto" folgt dem iPhone.
const mq = window.matchMedia('(prefers-color-scheme: dark)');
let mode = 'auto';
export function applyTheme(m = mode) {
  mode = m;
  const dark = m === 'dark' || (m === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d0e0a' : '#f4f2ec');
}
mq.addEventListener('change', () => applyTheme());
