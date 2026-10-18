/* ------------------------------------------------------------------ *
 * The Burn Book, opened (D58): every live grievance and debt on the
 * island, worst first. The evening report quotes one entry a night for
 * free; this is the whole ledger, and it is what the 'burnbook' rewarded
 * ad buys. Information, not drama: nothing here changes anything.
 * ------------------------------------------------------------------ */

import type { Memory } from '../sim/memory.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import { MEMORY_PHRASE } from '../sim/cards.ts';
import { el } from './el.ts';

const SHOW_GRUDGES = 12, SHOW_DEBTS = 6;

interface Entry { holder: VillagerId; about: VillagerId[]; kind: string; day: number; weight: number }

export function openBurnBook(memories: readonly Memory[], everyone: readonly Villager[], day: number): void {
  const name = (id: VillagerId) => everyone.find(v => v.id === id)?.name ?? 'someone';
  const ago = (m: Entry) => (m.day >= day ? 'today' : m.day === day - 1 ? 'yesterday' : `day ${m.day}`);
  const row = (m: Entry, worst: number) => el('div', { class: `bb-row ${m.weight < 0 ? 'grudge' : 'debt'}` },
    el('div', { class: 'bb-who' }, `${name(m.holder)} → ${m.about.length > 3 ? 'everyone who saw' : m.about.map(name).join(', ')}`),
    el('div', { class: 'bb-what' }, `${MEMORY_PHRASE[m.kind] ?? m.kind} · ${ago(m)}`),
    el('div', { class: 'bb-bar', style: `--w:${Math.round(100 * Math.min(1, Math.abs(m.weight) / worst))}%` }));
  // One humiliation is one grievance held against every witness; listed
  // per witness it fills the page with the same line five times.
  const merged = new Map<string, Entry>();
  for (const m of memories) {
    const key = `${m.holder}|${m.kind}|${m.day}|${Math.sign(m.weight)}`, e = merged.get(key);
    if (e) { e.about.push(m.about); e.weight = m.weight < 0 ? Math.min(e.weight, m.weight) : Math.max(e.weight, m.weight); }
    else merged.set(key, { holder: m.holder, about: [m.about], kind: m.kind, day: m.day, weight: m.weight });
  }
  const book = [...merged.values()];
  const grudges = book.filter(m => m.weight < -4).sort((a, b) => a.weight - b.weight).slice(0, SHOW_GRUDGES);
  const debts = book.filter(m => m.weight > 4).sort((a, b) => b.weight - a.weight).slice(0, SHOW_DEBTS);
  const worst = Math.max(1, ...book.map(m => Math.abs(m.weight)));
  const close = () => overlay.remove();
  const overlay = el('div', { class: 'burnbook', click: (e: Event) => { if (e.target === overlay) close(); } },
    el('div', { class: 'bb-sheet' },
      el('div', { class: 'bb-title' }, 'The Burn Book'),
      el('div', { class: 'bb-kicker' }, 'Held against'),
      grudges.length ? grudges.map(m => row(m, worst)) : el('div', { class: 'bb-empty' }, 'Nobody is holding anything. Yet.'),
      debts.length ? el('div', { class: 'bb-kicker' }, 'Owed') : null,
      debts.map(m => row(m, worst)),
      el('div', { class: 'actions' }, el('button', { class: 'go', click: close }, 'Close'))));
  document.body.appendChild(overlay);
}
