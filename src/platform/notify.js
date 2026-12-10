// Erinnerungen. Wichtig: Eine Web-App kann nur Mitteilungen auslösen, solange sie geöffnet
// (oder kurz im Hintergrund) ist. Echte Hintergrund-Erinnerungen gibt es erst mit der nativen App.
import { fmtTime } from '../core/index.js';

const fired = new Set();
export const supported = () => 'Notification' in window;
export const permission = () => (supported() ? Notification.permission : 'unsupported');
export async function ask() { return supported() ? Notification.requestPermission() : 'unsupported'; }

async function show(title, body, tag) {
  if (permission() === 'granted') {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) return reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png' });
      new Notification(title, { body, tag });
    } catch { /* ignorieren */ }
  }
}
/** Wird regelmäßig aufgerufen. Gibt Blöcke zurück, für die gerade eine Vorwarnung fällig ist (für die In-App-Anzeige). */
export function checkReminders(state, now) {
  const lead = state.settings.notifyLeadMin;
  const due = [];
  for (const b of state.blocks) {
    if (b.status !== 'planned' || b.date !== now.date) continue;
    const left = b.start - now.minutes;
    if (left <= lead && left >= 0 && !fired.has(b.id)) {
      fired.add(b.id);
      due.push(b);
      show(`In ${left || lead} Min: ${b.subject}`, `${b.title} · ${fmtTime(b.start)} Uhr`, b.id);
    }
  }
  return due;
}
export function testNotification() { return show('Life-App', 'So sehen Erinnerungen aus.', 'test'); }
