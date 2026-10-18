/* ------------------------------------------------------------------ *
 * The recap: how the island ended, as something worth sending to a
 * friend.
 *
 * The headline is camaraderie (score.ts). Under it, a line of plain
 * numbers, and then awards — Wrapped for a small, difficult island.
 * Every award is read off state the run already kept: the chronicle,
 * the Burn Book, the final standings. Nothing here is decided by the
 * recap itself, so nothing here can disagree with what the player saw.
 *
 * Every award has a fallback, so an island that dies on day three still
 * has a card worth looking at. Pure: no rng at all.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Memory } from './memory.ts';
import type { DaySummary } from './director.ts';
import type { Chronicle } from './chronicle.ts';
import { MEMORY_PHRASE } from './cards.ts';
import { camaraderie, labelFor } from './score.ts';
import { plural } from './template.ts';

export interface Award { id: string; title: string; line: string; detail?: string | undefined }

export interface Recap {
  seed: number;
  score: number;
  label: string;
  /** "6 friendships · 3 feuds · nobody friendless" */
  peace: string;
  /** "survived 20 days · 71 kumquats · 1 child" */
  facts: string;
  ending: string;
  awards: Award[];
}

export interface RecapInput {
  seed: number;
  last: DaySummary;
  chronicle: Chronicle;
  everyone: readonly Villager[];
  memories: readonly Memory[];
  exiled: readonly VillagerId[];
  killed: VillagerId | null;
  killer: VillagerId | null;
  diedOfIllness: VillagerId | null;
  /** Exiles another villager demanded (the ultimatum). */
  demandedBy?: ReadonlyMap<VillagerId, VillagerId>;
  knife: { day: number; finder: VillagerId; target: VillagerId; hidden: boolean; cameOut: number | null } | null;
}

const ENDINGS: Record<string, string> = {
  survived: 'The island made it.',
  starvation: 'The stores ran out.',
  death: 'Somebody did not make it.',
  killed: 'It was never really about the food.'
};

/** A grievance light enough to be weather rather than a grudge. */
const GRUDGE_FLOOR = 15;

const phrase = (kind: string) => MEMORY_PHRASE[kind] ?? 'what happened';
const between = (m: Memory, a: VillagerId, b: VillagerId) =>
  (m.holder === a && m.about === b) || (m.holder === b && m.about === a);

export function buildRecap(r: RecapInput): Recap {
  const name = (id: VillagerId) => r.everyone.find(v => v.id === id)?.name ?? 'someone';
  const byName = (n: string) => r.everyone.find(v => v.name === n);
  const night = r.chronicle.last;
  const score = camaraderie(r.chronicle.evenings);
  const friends = night?.friendships ?? [];
  const lonely = night?.friendless.length ?? 0;
  const kids = r.chronicle.births.length;

  const peace = [
    plural(friends.length, 'friendship'),
    plural(night?.feuds ?? 0, 'feud'),
    lonely === 0 ? 'nobody friendless' : `${lonely} without a friend`
  ].join(' · ');
  const facts = [
    r.last.gameOver ? `lasted ${plural(r.last.day, 'day')}` : `survived ${plural(r.last.day, 'day')}`,
    `${r.last.rations} kumquats`,
    kids ? `${kids} ${kids === 1 ? 'child' : 'children'}` : null
  ].filter(Boolean).join(' · ');

  const awards: Award[] = [];

  // The Generation — first, because it is the title of the game.
  for (const b of r.chronicle.births) {
    const kid = r.everyone.find(v => v.id === b.child);
    if (!kid) continue;
    const grown = kid.maturesOn === null;
    awards.push({
      id: 'generation', title: 'The Generation',
      line: `${name(b.parents[0])} + ${name(b.parents[1])} → ${kid.name}, ${kid.archetype}`,
      detail: (kid.conflicted
        ? 'Two very different parents made a child who argues with themselves. '
        : '')
        + (grown ? `Born day ${b.day}, grown by the end.` : `Born day ${b.day}, still small.`)
    });
  }

  // Closest — the camaraderie award, and the counterweight to the duo.
  const closest = [...friends].sort((x, y) => y[2] - x[2])[0];
  if (closest) {
    const since = r.chronicle.friendsSince(closest[0], closest[1]);
    awards.push({
      id: 'closest', title: 'Closest',
      line: `${name(closest[0])} & ${name(closest[1])}`,
      detail: since !== null ? `Friends since day ${since}.` : undefined
    });
  } else {
    awards.push({ id: 'closest', title: 'Closest', line: 'Nobody, in the end.',
      detail: 'Not one pair on the island would vouch for each other.' });
  }

  // Most Toxic Duo — ranked by grievance, never by affinity (D39).
  const duo = r.last.hostilePairs[0];
  if (duo) {
    const a = byName(duo.a), b = byName(duo.b);
    const worst = a && b ? [...r.memories].filter(m => between(m, a.id, b.id) && m.weight < 0)
      .sort((x, y) => x.weight - y.weight)[0] : undefined;
    awards.push({
      id: 'duo', title: 'Most Toxic Duo', line: `${duo.a} & ${duo.b}`,
      detail: worst ? `${name(worst.holder)} still brings up ${phrase(worst.kind)}, from day ${worst.since ?? worst.day}.` : undefined
    });
  } else {
    awards.push({ id: 'duo', title: 'Most Toxic Duo', line: 'Nobody.',
      detail: 'Every argument on this island got settled. Write that down.' });
  }

  // MVP — the island's own opinion, and what they did to earn it.
  const top = r.last.standings[0];
  if (top) {
    const debt = [...r.memories].filter(m => m.about === top.id && m.weight > 0)
      .sort((x, y) => y.weight - x.weight)[0];
    awards.push({
      id: 'mvp', title: 'MVP', line: top.name,
      detail: debt ? `${name(debt.holder)} has not forgotten ${phrase(debt.kind)}, from day ${debt.since ?? debt.day}.`
        : top.band === 'cherished' ? 'Cherished. Ask anyone.' : 'Kept their head down and their hands busy.'
    });
  }

  // The Grudge That Would Not Die — the OLDEST serious grievance still in
  // the Burn Book, and never the duo's: the duo already has a line, and the
  // first draft printed the same memory twice on one card.
  const duoIds = duo ? [byName(duo.a)?.id, byName(duo.b)?.id] : [];
  const serious = [...r.memories].filter(m => m.weight <= -GRUDGE_FLOOR);
  const grudge = (serious.filter(m => !(duoIds.includes(m.holder) && duoIds.includes(m.about))).length
      ? serious.filter(m => !(duoIds.includes(m.holder) && duoIds.includes(m.about)))
      : serious)
    .sort((x, y) => x.day - y.day || x.weight - y.weight)[0];
  awards.push(grudge
    ? { id: 'grudge', title: 'The Grudge',
        line: `${name(grudge.holder)} vs ${name(grudge.about)}`,
        detail: `Since day ${grudge.since ?? grudge.day}: ${phrase(grudge.kind)}. ${name(grudge.holder)} has not let it go.` }
    : { id: 'grudge', title: 'The Grudge', line: 'None.', detail: 'Nobody is still holding anything.' });

  // Body Count.
  const gone: string[] = [];
  if (r.diedOfIllness) gone.push(`${name(r.diedOfIllness)}, illness`);
  if (r.killed) gone.push(`${name(r.killed)}${r.killer ? `, by ${name(r.killer)}` : ''}`);
  for (const id of r.exiled) {
    const by = r.demandedBy?.get(id);
    gone.push(by ? `${name(id)}, exiled when ${name(by)} demanded it` : `${name(id)}, exiled`);
  }
  awards.push({ id: 'body', title: 'Body Count',
    line: gone.length ? gone.join(' · ') : 'None.',
    detail: gone.length ? undefined : 'Everybody who arrived is still here.' });

  // The Knife — only if one turned up. Text only (D37).
  if (r.knife) {
    const k = r.knife;
    awards.push({ id: 'knife', title: 'The Knife',
      line: `${name(k.finder)} found one on day ${k.day}${k.hidden ? ' and kept it' : ' and handed it over'}.`,
      detail: k.cameOut !== null ? `It came out on day ${k.cameOut}, aimed at ${name(k.target)}.`
        : k.hidden ? `${name(k.target)} never found out.` : undefined });
  }

  return {
    seed: r.seed, score, label: labelFor(score), peace, facts,
    ending: ENDINGS[r.last.gameOver ?? 'survived']!,
    awards
  };
}

/** The recap straight off a Director, which already holds every input. */
export function recapFrom(d: {
  seed: number; chronicle: Chronicle; everyone: readonly Villager[]; burnBook: readonly Memory[];
  exiled: readonly VillagerId[]; killed: VillagerId | null; killer: VillagerId | null;
  diedOfIllness: VillagerId | null; knife: RecapInput['knife'];
  demandedBy?: ReadonlyMap<VillagerId, VillagerId>;
}, last: DaySummary): Recap {
  return buildRecap({
    seed: d.seed, last, chronicle: d.chronicle, everyone: d.everyone, memories: d.burnBook,
    exiled: d.exiled, killed: d.killed, killer: d.killer, diedOfIllness: d.diedOfIllness, knife: d.knife,
    ...(d.demandedBy ? { demandedBy: d.demandedBy } : {})
  });
}
