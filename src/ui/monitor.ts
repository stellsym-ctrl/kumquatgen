/* ------------------------------------------------------------------ *
 * The relationship monitor (D61): who is in this scene, what the island
 * thinks of each of them, and how each pair stands — on screen while the
 * card is read and while its result plays.
 *
 * The review: "as the game shifts from scene to scene, there should be a
 * visual monitor of the current relationship status of all the characters
 * in that scene." Everything here was already in the engine; none of it
 * was drawn.
 *
 * Each pair is one bar from "can't stand each other" to "inseparable"
 * with a marker for each direction, because the two often differ and the
 * difference is the story (Marcus resents Priya; Priya has not noticed).
 * Tapping a face opens what that person holds against others and owes.
 * ------------------------------------------------------------------ */

import type { Director } from '../sim/director.ts';
import type { Relations } from '../sim/relations.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import { MEMORY_PHRASE } from '../sim/cards.ts';
import { bondStep } from '../sim/words.ts';
import { bandOf, type Band } from '../sim/standing.ts';
import { drawBust } from '../render/people.ts';
import { el } from './el.ts';

export const BADGE: Record<Band, { mark: string; word: string }> = {
  cherished: { mark: '★★', word: 'cherished' },
  'well liked': { mark: '★', word: 'well liked' },
  held: { mark: '', word: '' },
  diminished: { mark: '▼', word: 'losing face' },
  disgraced: { mark: '▼▼', word: 'in disgrace' }
};

/** -100..100 to a 0..100 position on the bar. */
const pos = (a: number) => Math.max(0, Math.min(100, (a + 100) / 2));

export function portrait(v: Villager, size = 40): HTMLCanvasElement {
  const c = el('canvas', { class: 'face', width: size * 2, height: size * 2, style: `width:${size}px;height:${size}px` });
  drawBust(c.getContext('2d')!, v, size * 2);
  return c;
}

/** `changed`: pair keys "a|b" (sorted) to pulse, after a choice. */
export function monitor(d: Director, rel: Relations, ids: readonly VillagerId[], changed: ReadonlySet<string> = new Set()): HTMLElement {
  const people = ids.map(id => d.everyone.find(v => v.id === id)).filter((v): v is Villager => !!v && !d.children.includes(v.id));
  const detail = el('div', { class: 'mon-detail' });
  let open: VillagerId | null = null;
  const show = (v: Villager) => {
    if (open === v.id) { open = null; detail.replaceChildren(); return; }
    open = v.id;
    const book = d.burnBook, name = (id: VillagerId) => d.everyone.find(x => x.id === id)?.name ?? 'someone';
    const grudge = book.filter(m => m.holder === v.id && m.weight < -4).sort((a, b) => a.weight - b.weight)[0];
    const debt = book.filter(m => m.holder === v.id && m.weight > 4).sort((a, b) => b.weight - a.weight)[0];
    const against = book.filter(m => m.about === v.id && m.weight < -4).sort((a, b) => a.weight - b.weight)[0];
    detail.replaceChildren(...[
      el('div', { class: 'mon-who' }, `${v.name}${BADGE[bandOf(d.standingOf(v.id))].word ? ` · ${BADGE[bandOf(d.standingOf(v.id))].word}` : ''}`),
      grudge ? el('div', { class: 'bad' }, `Holds ${MEMORY_PHRASE[grudge.kind] ?? 'something'} against ${name(grudge.about)}`) : null,
      against ? el('div', { class: 'bad' }, `${name(against.holder)} holds ${MEMORY_PHRASE[against.kind] ?? 'something'} against them`) : null,
      debt ? el('div', { class: 'good' }, `Grateful to ${name(debt.about)} for ${MEMORY_PHRASE[debt.kind] ?? 'something'}`) : null,
      !grudge && !debt && !against ? el('div', {}, 'Nothing on the books.') : null].filter((x): x is HTMLDivElement => !!x));
  };

  const faces = people.map(v => {
    const b = BADGE[bandOf(d.standingOf(v.id))];
    return el('button', { class: 'mon-face', click: () => show(v), 'aria-label': `${v.name}${b.word ? `, ${b.word}` : ''}` },
      portrait(v),
      el('span', { class: 'mon-name' }, v.name),
      b.mark ? el('span', { class: `mon-badge ${b.mark.includes('★') ? 'up' : 'down'}` }, b.mark) : null);
  });

  const pairs: HTMLElement[] = [];
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i]!, b = people[j]!, ab = rel.get(a.id, b.id).affinity, ba = rel.get(b.id, a.id).affinity;
    const step = bondStep(Math.min(ab, ba)), key = [a.id, b.id].sort().join('|');
    // Say it when the two directions are a whole step apart: that is the
    // version of the relationship the drama is made of.
    const low = ab < ba ? a : b, high = low === a ? b : a;
    const lop = bondStep(ab) === bondStep(ba) ? ''
      : Math.min(ab, ba) < -15 ? `${low.name} is the one holding the grudge`
      : `${high.name} is keener than ${low.name}`;
    pairs.push(el('div', { class: `mon-pair ${step.tone}${changed.has(key) ? ' changed' : ''}` },
      el('div', { class: 'mon-pair-head' },
        el('span', { class: 'mon-pair-names' }, `${a.name} & ${b.name}`),
        el('span', { class: 'mon-pair-word' }, step.label)),
      el('div', { class: 'mon-bar' },
        // Two markers on the same spot would hide one: nudge them apart.
        el('i', { class: `mon-mark${Math.abs(ab - ba) < 14 ? ' hi' : ''}`, style: `left:${pos(ab)}%`, title: `${a.name} about ${b.name}` }, a.name.charAt(0)),
        el('i', { class: `mon-mark${Math.abs(ab - ba) < 14 ? ' lo' : ''}`, style: `left:${pos(ba)}%`, title: `${b.name} about ${a.name}` }, b.name.charAt(0))),
      lop ? el('div', { class: 'mon-lop' }, lop) : null));
  }

  return el('div', { class: 'monitor' },
    el('div', { class: 'mon-faces' }, faces),
    pairs.length ? el('div', { class: 'mon-pairs' }, pairs.slice(0, 3)) : null,
    detail);
}

/** Pair keys whose step on the scale changed, for the pulse. */
export function changedPairs(before: ReadonlyMap<string, number>, rel: Relations, ids: readonly VillagerId[]): Set<string> {
  const out = new Set<string>();
  for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    const w0 = Math.min(before.get(`${a}>${b}`) ?? 0, before.get(`${b}>${a}`) ?? 0);
    const w1 = rel.worst(a, b);
    if (Math.abs(w1 - w0) >= 5) out.add([a, b].sort().join('|'));
  }
  return out;
}
