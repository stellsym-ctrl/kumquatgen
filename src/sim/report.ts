/* ------------------------------------------------------------------ *
 * The evening report.
 *
 * This is the share artifact and the game's voice. It fires every
 * session, not at the end of a four-hour campaign, which is what gives
 * every sitting a screenshot. Written as a group chat because that is
 * legible in a two-second scroll.
 * ------------------------------------------------------------------ */

import { bondPhrase } from './words.ts';
import { streamFor } from '../core/rng.ts';
import type { Villager, VillagerId } from './villager.ts';
import type { DayEvent, DaySummary } from './director.ts';
import type { Memory } from './memory.ts';
import { MEMORY_PHRASE } from './cards.ts';
import type { Rng } from '../core/rng.ts';
import { fill, plural } from './template.ts';
import threads from '../content/chat.json' with { type: 'json' };
import templates from '../content/templates.json' with { type: 'json' };

export interface Message {
  from: string | null;   // null = system line
  text: string;
  kind: 'say' | 'system' | 'receipt';
  /** For a line of a card's thread: which of the day's events it is about,
   *  so a clip of that card can caption itself with its own chat. */
  of?: number;
}

type Thread = Array<[string, string]>;
const BOOK = threads as unknown as Record<string, Thread[]>;

export interface ReportInput {
  summary: DaySummary;
  cast: Villager[];
  /** Villagers not in camp. They do not speak in the evening group chat. */
  away?: readonly VillagerId[];
  /** Grievances adopted villagers brought with them, about people on other
   *  islands. They cannot move a relationship here — there is nobody to
   *  hold them against — but they get said, and that is the feature. */
  carried?: ReadonlyMap<VillagerId, readonly { kind: string; about: string; weight: number }[]>;
  memories: readonly Memory[];
  /** The island seed, NOT an rng. Taking the seed makes it impossible to
   *  hand the report the simulation's stream by accident. */
  seed: number;
}

/** Holds variant history across days. Uniform random with replacement makes
 *  six variants feel like three — the same line turns up on day 6 and day 8
 *  word for word. Deliberately NOT owned by the director: presentation state
 *  stays out of the simulation. */
export class Reporter {
  private readonly seed: number;
  private readonly recent = new Map<string, number[]>();
  constructor(seed: number) { this.seed = seed; }

  /** Pick an index, avoiding the last ceil(n/2) used for this key. */
  private pick(key: string, n: number, rng: Rng): number {
    const used = this.recent.get(key) ?? [];
    const free = Array.from({ length: n }, (_, i) => i).filter(i => !used.includes(i));
    const pool = free.length ? free : Array.from({ length: n }, (_, i) => i);
    const choice = pool[Math.floor(rng() * pool.length)]!;
    const window = Math.max(1, Math.ceil(n / 2));
    this.recent.set(key, [choice, ...(free.length ? used : [])].slice(0, window));
    return choice;
  }

  build(input: ReportInput): Message[] {
    return render(input, (key, n, rng) => this.pick(key, n, rng));
  }
}

/** One-off report with no history. Used by tests and anything stateless. */
export function buildReport(input: ReportInput): Message[] {
  return render(input, (_key, n, rng) => Math.floor(rng() * n));
}

type Choose = (key: string, n: number, rng: Rng) => number;

function render({ summary, cast, memories, seed, away = [], carried }: ReportInput, choose: Choose): Message[] {
  const rng = streamFor(seed, 'report', summary.day);
  const byId = new Map(cast.map(v => [v.id, v]));
  const out: Message[] = [];

  for (const [of, ev] of summary.events.entries()) {
    const variants = BOOK[ev.threadKey];
    if (!variants?.length) {
      // Missing copy is a content bug, not a crash. Fall back to the card's
      // own outcome line so the report still reads.
      out.push({ from: null, text: ev.outcome, kind: 'system' });
      continue;
    }
    const thread = variants[choose(ev.threadKey, variants.length, rng)]!;
    const slots = roleSlots(ev, byId, cast, rng, away);
    for (const [role, line] of thread) {
      const speaker = resolveSpeaker(role, ev, byId, cast, rng, away);
      if (!speaker) continue;
      out.push({ from: speaker.name, text: fill(line, slots, false), kind: 'say', of });
    }
  }

  const usedPhrases = new Set(summary.events.map(e => e.slots['MEM']).filter(Boolean));
  const receipt = pickReceipt(memories, summary.day, byId, rng, usedPhrases, choose);
  if (receipt) out.push(receipt);

  // Somebody is still arguing with a person nobody here has met. Once in a
  // while, not every night: the joke is the repetition, and repetition that
  // is actually nightly stops being a joke.
  const baggage = pickCarried(carried, cast, away, rng, choose);
  if (baggage) out.push(baggage);

  // The knife arc has no card in the middle of it on purpose. This is where
  // the dread lives: the player knows and the island does not, and the way
  // out is the mediation card that already exists.
  const watch = summary.knifeWatch;
  if (watch) {
    const lines = (templates as unknown as Record<string, string[]>).dread!;
    out.push({
      from: null, kind: 'receipt',
      text: fill(lines[choose('dread', lines.length, rng)]!, { A: watch.holder, B: watch.target })
    });
  }

  for (const beat of summary.beats ?? []) out.push({ from: null, text: beat, kind: 'system' });
  out.push({ from: null, text: `${summary.rations} rations in the stockpile`, kind: 'system' });
  if (summary.sick) out.push({ from: null, text: `${summary.sick} is sick`, kind: 'system' });
  // The defining feud first and loudest, because that is the one the island
  // is actually about. hostilePairs() ranks by accumulated grievance rather
  // than by clamped affinity for exactly this line's benefit.
  const [feud, next] = summary.hostilePairs;
  if (feud) out.push({ from: null, kind: 'system',
    text: `${feud.a} and ${feud.b} are the story of this island. They ${bondPhrase(feud.affinity)}.` });
  if (next) out.push({ from: null, kind: 'system',
    text: `${next.a} and ${next.b} are not speaking either` });
  return out;
}

/** Slots available to every line in a thread: each role's name, plus the
 *  card's own extras (the remembered thing, the day it happened). */
function roleSlots(
  ev: DayEvent, byId: Map<VillagerId, Villager>, cast: Villager[], rng: Rng,
  away: readonly VillagerId[] = []
): Record<string, string> {
  const slots: Record<string, string> = { ...ev.slots };
  for (const [role, id] of Object.entries(ev.roles)) {
    const v = byId.get(id);
    if (v) slots[role.toUpperCase()] = v.name;
  }
  const bystander = pickBystander(ev, cast, rng, away);
  if (bystander) slots['OTHER'] = bystander.name;
  return slots;
}

function resolveSpeaker(
  role: string, ev: DayEvent, byId: Map<VillagerId, Villager>, cast: Villager[], rng: Rng,
  away: readonly VillagerId[] = []
): Villager | undefined {
  if (role === 'other') return pickBystander(ev, cast, rng, away);
  const id = ev.roles[role];
  return id ? byId.get(id) : undefined;
}

/** Someone uninvolved chiming in is what makes a thread feel like a group
 *  rather than a scene between two people.
 *
 *  Never somebody who is not there. A villager who has gone missing or
 *  walked out of camp turning up in the evening group chat to comment on
 *  the harvest is the single fastest way to break the fiction — and the
 *  bystander is picked from the roster, so it would have happened to every
 *  such arc on every day of it. */
function pickBystander(ev: DayEvent, cast: Villager[], rng: Rng, away: readonly VillagerId[] = []): Villager | undefined {
  const involved = new Set(Object.values(ev.roles));
  const here = cast.filter(v => !away.includes(v.id));
  const rest = here.filter(v => !involved.has(v.id));
  return rest.length ? rest[Math.floor(rng() * rest.length)] : here[0] ?? cast[0];
}

/** An adopted villager's unfinished business with somebody on another
 *  island. Flavour with no mechanical weight at all, which is exactly why
 *  it is safe to let a stranger's text reach it: the name has already been
 *  through normalizeName at the island border. */
function pickCarried(
  carried: ReportInput['carried'], cast: Villager[], away: readonly VillagerId[],
  rng: Rng, choose: Choose
): Message | null {
  if (!carried || !carried.size) return null;
  const holders = [...carried.entries()]
    .filter(([id, list]) => list.length && !away.includes(id) && cast.some(v => v.id === id));
  if (!holders.length) return null;
  if (rng() > 0.34) return null;          // roughly every third evening
  const [id, list] = holders[Math.floor(rng() * holders.length)]!;
  const who = cast.find(v => v.id === id)!;
  const g = list[Math.floor(rng() * list.length)]!;
  const lines = (templates as unknown as Record<string, string[]>).carried!;
  const tpl = lines[choose('carried', lines.length, rng)]!;
  return {
    from: null,
    kind: 'receipt',
    text: fill(tpl, { A: who.name, B: g.about, MEM: MEMORY_PHRASE[g.kind] ?? 'it' })
  };
}

/** One line a day that quotes the Burn Book directly. The difference between
 *  "is annoyed with you" and "has not forgotten the kumquats on day 4" is
 *  the entire product, so it gets a guaranteed slot. */
function pickReceipt(
  memories: readonly Memory[], day: number, byId: Map<VillagerId, Villager>, rng: Rng,
  skip: Set<string | undefined>, choose: Choose
): Message | null {
  const ripe = memories.filter(m =>
    m.day < day && Math.abs(m.weight) > 6 && !skip.has(MEMORY_PHRASE[m.kind]));
  if (!ripe.length) return null;
  const m = ripe[Math.floor(rng() * ripe.length)]!;
  const holder = byId.get(m.holder), about = byId.get(m.about);
  if (!holder || !about) return null;
  const t = templates as unknown as Record<string, string[]>;
  // The public kinds get their own voice. A humiliation is not a grievance
  // against one person and a debt the whole island owes someone is not the
  // same as being grateful to them, so neither should borrow those lines.
  const lines =
    m.kind === 'humiliation' ? t.humiliation!
    : m.kind === 'owed' ? t.owed!
    : m.weight < 0 ? t.grudge! : t.credit!;
  const tpl = lines[choose(`receipt.${m.kind === 'humiliation' || m.kind === 'owed' ? m.kind : m.weight < 0 ? 'grudge' : 'credit'}`, lines.length, rng)]!;
  return {
    from: null,
    kind: 'receipt',
    text: fill(tpl, {
      A: holder.name, B: about.name,
      MEM: MEMORY_PHRASE[m.kind] ?? 'it',
      DAY: String(m.since ?? m.day),
      DAYS: plural(Math.max(1, day - (m.since ?? m.day)), 'day')
    }, false)
  };
}
