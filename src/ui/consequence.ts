/* ------------------------------------------------------------------ *
 * What a choice did (D60).
 *
 * Every option moves affinity, respect, food and the Burn Book, and until
 * now none of it was visible until the evening, if at all: the player
 * picked "Let them try" and the next card appeared. This takes a snapshot
 * of the island before a choice and one after, and turns the difference
 * into (a) a few plain sentences for the result panel and (b) reactions
 * the stage draws over the villagers' heads.
 *
 * Reads the Director's public surface only; changes nothing.
 * ------------------------------------------------------------------ */

import type { Director } from '../sim/director.ts';
import type { Relations } from '../sim/relations.ts';
import type { VillagerId } from '../sim/villager.ts';
import { MEMORY_PHRASE } from '../sim/cards.ts';
import { bondStep, BOND_STEPS } from '../sim/words.ts';
import { bandOf, type Band } from '../sim/standing.ts';

const BAND_NEWS: Record<Band, string> = {
  cherished: 'is cherished by the island now', 'well liked': 'is well liked now', held: 'is back to ordinary standing',
  diminished: 'is losing the island\'s respect', disgraced: 'is in disgrace'
};

export interface Snapshot {
  aff: Map<string, number>;
  standing: Map<VillagerId, number>;
  memory: Map<string, number>;
  rations: number;
}

/** Something to draw over a villager's head. */
export interface Reaction {
  id: VillagerId;
  kind: 'warm' | 'cold' | 'up' | 'down';
  /** Who it is about, for turning toward or away. */
  toward?: VillagerId;
  size: number;
}

export interface Line { text: string; tone: 'good' | 'bad' | 'neutral' }
export interface Consequences { lines: Line[]; reactions: Reaction[] }

const pk = (a: VillagerId, b: VillagerId) => `${a}>${b}`;

export function snapshot(d: Director, rel: Relations): Snapshot {
  const ids = d.everyone.map(v => v.id), aff = new Map<string, number>(), standing = new Map<VillagerId, number>();
  for (const a of ids) for (const b of ids) if (a !== b) aff.set(pk(a, b), rel.get(a, b).affinity);
  for (const id of ids) if (!d.children.includes(id)) standing.set(id, d.standingOf(id));
  const memory = new Map<string, number>();
  for (const m of d.burnBook) memory.set(`${m.holder}|${m.about}|${m.kind}`, m.weight);
  return { aff, standing, memory, rations: d.state.rations };
}

const NOTICE = 5;       // smaller affinity moves are weather, not news
const STANDING_NOTICE = 3;

export function consequences(d: Director, rel: Relations, before: Snapshot): Consequences {
  const after = snapshot(d, rel), name = (id: VillagerId) => d.everyone.find(v => v.id === id)?.name ?? 'someone';
  const lines: (Line & { rank: number })[] = [], reactions: Reaction[] = [];

  // Pairs that crossed a step on the scale are the headline: "are friends
  // now" is a story, "+6" is a stat.
  const ids = d.everyone.map(v => v.id), seen = new Set<string>();
  for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    const w0 = Math.min(before.aff.get(pk(a, b)) ?? 0, before.aff.get(pk(b, a)) ?? 0);
    const w1 = Math.min(after.aff.get(pk(a, b)) ?? 0, after.aff.get(pk(b, a)) ?? 0);
    const s0 = bondStep(w0), s1 = bondStep(w1);
    if (s0 === s1) continue;
    const up = BOND_STEPS.indexOf(s1) > BOND_STEPS.indexOf(s0);
    seen.add(pk(a, b)); seen.add(pk(b, a));
    lines.push({ rank: 100, tone: up ? 'good' : 'bad',
      text: `${name(a)} and ${name(b)} ${s1.phrase} now.`.replace(' get along well enough now.', ' are back to getting along.') });
  }

  // The biggest one-way moves, each felt by somebody about somebody.
  const moves = [...after.aff].map(([k, v]) => ({ k, d: v - (before.aff.get(k) ?? v) }))
    .filter(m => Math.abs(m.d) >= NOTICE).sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
  for (const m of moves) {
    const [from, to] = m.k.split('>') as [VillagerId, VillagerId];
    reactions.push({ id: from, toward: to, kind: m.d > 0 ? 'warm' : 'cold', size: Math.min(1, Math.abs(m.d) / 24) });
    if (seen.has(m.k) || lines.filter(l => l.rank === 50).length >= 2) continue;
    const big = Math.abs(m.d) >= 15;
    lines.push({ rank: 50 + Math.abs(m.d) / 100, tone: m.d > 0 ? 'good' : 'bad',
      text: m.d > 0 ? `${name(from)} ${big ? 'thinks a lot more' : 'thinks a little more'} of ${name(to)}.`
                    : `${name(from)} ${big ? 'has gone cold on' : 'is cooler toward'} ${name(to)}.` });
  }

  // Standing: what the whole island thinks, rising or falling.
  for (const [id, s1] of after.standing) {
    const s0 = before.standing.get(id) ?? s1, dv = s1 - s0;
    if (Math.abs(dv) < STANDING_NOTICE) continue;
    reactions.push({ id, kind: dv > 0 ? 'up' : 'down', size: Math.min(1, Math.abs(dv) / 12) });
    const b0 = bandOf(s0), b1 = bandOf(s1);
    lines.push({ rank: b0 !== b1 ? 80 : 40 + Math.abs(dv) / 100, tone: dv > 0 ? 'good' : 'bad',
      text: b0 !== b1 ? `${name(id)} ${BAND_NEWS[b1]}.`
                      : dv > 0 ? `The island thinks more of ${name(id)}.` : `${name(id)} lost face with the island.` });
  }

  // The Burn Book: what somebody will now remember.
  for (const m of d.burnBook) {
    const k = `${m.holder}|${m.about}|${m.kind}`, w0 = before.memory.get(k) ?? 0;
    if (Math.abs(m.weight - w0) < 6) continue;
    const what = MEMORY_PHRASE[m.kind] ?? 'this';
    lines.push({ rank: 70 + Math.abs(m.weight - w0) / 1000, tone: m.weight < 0 ? 'bad' : 'good',
      text: m.weight < 0 ? `${name(m.holder)} will not forget ${what}.` : `${name(m.holder)} is grateful to ${name(m.about)} for ${what}.` });
  }

  const food = after.rations - before.rations;
  if (food) lines.push({ rank: 60, tone: food > 0 ? 'good' : 'bad',
    text: food > 0 ? `+${food} ${food === 1 ? 'kumquat' : 'kumquats'} to the stockpile.` : `−${-food} ${food === -1 ? 'kumquat' : 'kumquats'} from the stockpile.` });

  // Say each person once at most per kind of news, best first, five lines.
  lines.sort((p, q) => q.rank - p.rank);
  const out: Line[] = [], said = new Set<string>();
  for (const l of lines) { if (said.has(l.text)) continue; said.add(l.text); out.push({ text: l.text, tone: l.tone }); if (out.length === 5) break; }
  if (!out.length) out.push({ text: 'Nothing much changed between anyone. This time.', tone: 'neutral' });
  return { lines: out, reactions: strongestPerVillager(reactions) };
}

/** One emote per head: the strongest thing they feel. */
function strongestPerVillager(rs: Reaction[]): Reaction[] {
  const best = new Map<VillagerId, Reaction>();
  for (const r of rs) { const b = best.get(r.id); if (!b || r.size > b.size) best.set(r.id, r); }
  return [...best.values()];
}
