/* ------------------------------------------------------------------ *
 * The island epilogue (D67).
 *
 * The recap's score and awards say how an island did; this says what
 * happened on it, in the order a person would tell it: who arrived and
 * who was left, the feud the island was about and how it began and
 * ended, who earned the island's trust and by doing what, the closest
 * friends at the end, and any promise and whether it was kept. Then the
 * last thing anyone said.
 *
 * Every line is generated from the Burn Book, the summary and the
 * threads: there is no fixed ending. Presentation only — the variant
 * of the closing chat comes from its own stream, never the sim's.
 * ------------------------------------------------------------------ */

import type { Villager, VillagerId } from './villager.ts';
import type { Memory } from './memory.ts';
import type { DaySummary } from './director.ts';
import { MEMORY_PHRASE } from './cards.ts';
import { streamFor } from '../core/rng.ts';

export interface Epilogue {
  title: string;
  lines: string[];
  stats: { label: string; value: string }[];
  chat: { from: string; text: string }[];
}

export interface EpilogueInput {
  seed: number;
  last: DaySummary;
  everyone: readonly Villager[];
  memories: readonly Memory[];
  exiled: readonly VillagerId[];
  killed: VillagerId | null;
  diedOfIllness: VillagerId | null;
  children: readonly VillagerId[];
  away: readonly VillagerId[];
  between(a: VillagerId, b: VillagerId): number;
}

const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const num = (n: number) => NUM[n] ?? String(n);
const COST: Record<string, (who: string) => string> = {
  covered: w => `covering for ${w}`, mediation: w => `talking ${w} down`, trek: w => `walking all night for ${w}`,
  rescue: w => `going looking for ${w}`, stoodby: w => `standing up for ${w}`, tookmein: w => `taking ${w} in`,
  repaid: w => `paying ${w} back`, dinner: w => `a dinner for ${w}`
};

/** How a feud's first grievance reads after "It began with". */
const BEGAN: Record<string, string> = {
  humiliation: 'a public humiliation', refusal: 'a refusal to walk for someone', nobodycame: 'the days nobody came looking', used: 'being taken for granted',
  shift: 'an extra shift', brokenword: 'a broken promise', accused: 'an accusation over a basket of kumquats'
};

/** The last night, in the voice of whoever is left. A is the closest of
 *  friends, B the one with the feud, C anybody else. */
const FINAL: Record<string, [string, string][][]> = {
  lasted: [
    [['A', 'i think we are going to miss this place'], ['B', 'speak for yourself'], ['C', 'i will miss the silence when everyone leaves']],
    [['A', 'twenty days'], ['C', 'twenty days'], ['B', 'felt like forty']],
    [['B', 'for the record i was right about all of it'], ['A', 'it is the last night'], ['B', 'and i was right']],
    [['C', 'does anyone want the last kumquat'], ['A', 'split it'], ['B', 'i do not want anything from anyone here'], ['C', 'more for us then']]
  ],
  starvation: [
    [['A', 'there is nothing left'], ['B', 'i noticed'], ['C', 'we should have shared better'], ['B', 'we should have worked better']],
    [['C', 'who ate the last one'], ['A', 'nobody. there was no last one'], ['B', 'classic']],
    [['A', 'we nearly made it'], ['C', 'we nearly did a lot of things']]
  ],
  death: [
    [['A', 'it is very quiet'], ['C', 'yes'], ['B', 'nobody say anything for a bit']],
    [['C', 'i keep setting out too many bowls'], ['A', 'leave it'], ['B', 'leave it']],
    [['B', 'we should have gone'], ['A', 'we know'], ['C', 'we all know']]
  ],
  killed: [
    [['A', 'nobody is going to talk about it'], ['C', 'no'], ['B', 'no']],
    [['C', 'i want to go home'], ['A', 'we all want to go home']],
    [['B', 'it was not supposed to go like this'], ['A', 'it went exactly like this though'], ['C', 'stop']]
  ]
};

export function epilogue(e: EpilogueInput): Epilogue {
  const { last } = e, byId = new Map(e.everyone.map(v => [v.id, v])), byName = new Map(e.everyone.map(v => [v.name, v]));
  const name = (id: VillagerId) => byId.get(id)?.name ?? 'someone';
  const gone = new Set([...e.exiled, ...(e.killed ? [e.killed] : []), ...(e.diedOfIllness ? [e.diedOfIllness] : [])]);
  const born = e.everyone.filter(v => v.parents);
  const arrived = e.everyone.length - born.length;
  const left = e.everyone.filter(v => !gone.has(v.id) && !e.away.includes(v.id));
  const adults = left.filter(v => !e.children.includes(v.id));
  const lines: string[] = [];

  lines.push(`${num(arrived)} villagers arrived. ${num(left.length - born.filter(b => left.includes(b)).length)} made it to the final night`
    + (born.length ? `, and ${born.length === 1 ? 'one child was born there and was grown four days later, as they are here' : `${num(born.length).toLowerCase()} children were born there and grown four days later, as they are here`}.` : '.'));

  // The feud the island was about, and how it began and ended.
  const feud = last.hostilePairs[0];
  if (feud) {
    const a = byName.get(feud.a), b = byName.get(feud.b);
    if (a && b) {
      const first = e.memories.filter(m => (m.holder === a.id && m.about === b.id) || (m.holder === b.id && m.about === a.id))
        .filter(m => m.weight < 0).sort((x, y) => (x.since ?? x.day) - (y.since ?? y.day))[0];
      const began = first ? ` It began with ${BEGAN[first.kind] ?? MEMORY_PHRASE[first.kind] ?? 'something small'} on day ${first.since ?? first.day}` : ' It began small';
      const out = [a, b].find(v => gone.has(v.id) || e.away.includes(v.id));
      const ended = out
        ? e.exiled.includes(out.id) ? `, and ended with ${out.name} being sent away.`
        : e.killed === out.id ? ', and ended the worst way it could.'
        : e.away.includes(out.id) ? `, and ended with ${out.name} walking up the ridge.`
        : e.diedOfIllness === out.id ? `, and ended when ${out.name} died.`
        : '.'
        : e.between(a.id, b.id) >= 30 ? ', and somehow ended in friendship.' : '. It never ended.';
      lines.push(`${a.name} and ${b.name} were the story of this island.${began}${ended}`);
    }
  }

  // Who the island trusted most, and for what.
  const top = [...last.standings].filter(s => adults.some(v => v.id === s.id)).sort((x, y) => y.value - x.value)[0];
  if (top && top.value >= 20) {
    const why = e.memories.filter(m => m.about === top.id && m.weight > 0 && COST[m.kind])
      .sort((x, y) => y.weight - x.weight)[0];
    lines.push(why
      ? `${top.name} ended as the island's most trusted villager, after ${COST[why.kind]!(name(why.holder))} on day ${why.since ?? why.day}.`
      : `${top.name} ended as the island's most trusted villager.`);
  }

  // The closest friends left at the end.
  let pair: [Villager, Villager] | null = null, best = 29;
  for (const x of adults) for (const y of adults) if (x.id < y.id && e.between(x.id, y.id) > best) { best = e.between(x.id, y.id); pair = [x, y]; }
  if (pair) {
    const couple = last.settled.find(s => [s.a, s.b].includes(pair![0].id) && [s.a, s.b].includes(pair![1].id));
    lines.push(couple
      ? `${pair[0].name} and ${pair[1].name} entered the final night together, as they had been since day ${couple.since}.`
      : `${pair[0].name} and ${pair[1].name} entered the final night as the island's closest friends.`);
  }

  // Promises: kept, broken, or never tested.
  for (const m of e.memories) {
    if (m.kind === 'keptword') lines.push(`${name(m.about)} promised to come for ${name(m.holder)}, and did.`);
    if (m.kind === 'brokenword') lines.push(`${name(m.about)} promised to come for ${name(m.holder)}, and did not.`);
  }
  for (const t of last.threads.filter(t => t.kind === 'promise'))
    lines.push(`${name(String(t.state.to))} promised to come for ${name(t.subject)}. It was never put to the test.`);

  if (e.diedOfIllness) lines.push(`${name(e.diedOfIllness)} did not live to see the end of it.`);

  // Title: what kind of island it was.
  const days = last.day, over = last.gameOver;
  const friendships = adults.flatMap((x, i) => adults.slice(i + 1).filter(y => e.between(x.id, y.id) >= 30)).length;
  const title = over === 'starvation' ? `${days} days. The stores ran out first.`
    : over === 'death' ? `${days} days. Not everyone made it.`
    : over === 'killed' ? `${days} days. It was never about the food.`
    : last.hostilePairs.length >= 4 ? 'Twenty days. Nobody forgot anything.'
    : friendships >= 4 ? 'Twenty days, and most of them friends.'
    : 'Twenty days, and still standing.';

  const stats = [
    { label: 'Remaining', value: `${left.length}/${e.everyone.length}` },
    { label: friendships === 1 ? 'Friendship' : 'Friendships', value: String(friendships) },
    { label: 'Sent away', value: String(e.exiled.length) }
  ];

  // The last thing anybody said.
  const A = pair?.[0] ?? adults[0], feudIn = feud ? [byName.get(feud.a), byName.get(feud.b)].find(v => v && left.includes(v)) : undefined;
  const B = feudIn && feudIn !== A ? feudIn : adults.find(v => v !== A);
  const C = adults.find(v => v !== A && v !== B) ?? B;
  const pool = FINAL[over ?? 'lasted'] ?? FINAL.lasted!;
  const variant = pool[Math.floor(streamFor(e.seed, 'epilogue', days)() * pool.length)]!;
  const who: Record<string, Villager | undefined> = { A, B, C };
  const chat = A && B ? variant.map(([r, text]) => ({ from: who[r]?.name ?? A.name, text })) : [];

  return { title, lines, stats, chat };
}

/** The epilogue straight off a Director. */
export function epilogueFrom(d: {
  seed: number; everyone: readonly Villager[]; burnBook: readonly Memory[]; exiled: readonly VillagerId[];
  killed: VillagerId | null; diedOfIllness: VillagerId | null; children: readonly VillagerId[]; away: readonly VillagerId[];
  between(a: VillagerId, b: VillagerId): number;
}, last: DaySummary): Epilogue {
  return epilogue({ seed: d.seed, last, everyone: d.everyone, memories: d.burnBook, exiled: d.exiled, killed: d.killed,
    diedOfIllness: d.diedOfIllness, children: d.children, away: d.away, between: (a, b) => d.between(a, b) });
}
