// Verbindet Kern, Speicher und Oberfläche. Jede Änderung läuft über update().
import { replan, markMissed, nowParts, analyze } from './core/index.js';
import { loadState, saveState } from './platform/storage.js';

let state = loadState();
const listeners = new Set();
let cache = null; // { warnings } – wird bei Änderungen neu berechnet

export const getState = () => state;
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const setState = (s) => { state = s; cache = null; replan(state, nowParts()); saveState(state); listeners.forEach((f) => f()); };

/** fn verändert den Zustand; danach wird (optional) neu geplant, gespeichert und neu gezeichnet. */
export function update(fn, { plan = true } = {}) {
  fn(state);
  if (plan) replan(state, nowParts());
  cache = null;
  saveState(state);
  listeners.forEach((f) => f());
}
export function warnings() {
  if (!cache) cache = analyze(state, nowParts());
  return cache.warnings;
}
/** Regelmäßig aufrufen: verpasste Blöcke erkennen. */
export function tick() {
  const changed = markMissed(state, nowParts());
  if (changed) { cache = null; saveState(state); listeners.forEach((f) => f()); }
  return changed;
}
// Beim Start einmal sauber planen
markMissed(state, nowParts());
replan(state, nowParts());
saveState(state);
