/* ------------------------------------------------------------------ *
 * The evening report.
 *
 * This is the share artifact and the game's voice. It fires every
 * session, not at the end of a four-hour campaign, which is what gives
 * every sitting a screenshot. Written as a group chat because that is
 * legible in a two-second scroll.
 * ------------------------------------------------------------------ */

import type { Rng } from '../core/rng.ts';
import type { Villager, VillagerId } from './villager.ts';
import type { DayEvent, DaySummary } from './director.ts';
import type { Memory } from './memory.ts';
import { MEMORY_PHRASE } from './cards.ts';
import { fill, plural } from './template.ts';
import threads from '../content/chat.json' with { type: 'json' };
import templates from '../content/templates.json' with { type: 'json' };

export interface Message {
  from: string | null;   // null = system line
  text: string;
  kind: 'say' | 'system' | 'receipt';
}

type Thread = Array<[string, string]>;
const BOOK = threads as unknown as Record<string, Thread[]>;

export interface ReportInput {
  summary: DaySummary;
  cast: Villager[];
  memories: readonly Memory[];
  rng: Rng;
}

export function buildReport({ summary, cast, memories, rng }: ReportInput): Message[] {
  const byId = new Map(cast.map(v => [v.id, v]));
  const out: Message[] = [];

  for (const ev of summary.events) {
    const variants = BOOK[ev.threadKey];
    if (!variants?.length) {
      // Missing copy is a content bug, not a crash. Fall back to the card's
      // own outcome line so the report still reads.
      out.push({ from: null, text: ev.outcome, kind: 'system' });
      continue;
    }
    const thread = variants[Math.floor(rng() * variants.length)]!;
    const slots = roleSlots(ev, byId, cast, rng);
    for (const [role, line] of thread) {
      const speaker = resolveSpeaker(role, ev, byId, cast, rng);
      if (!speaker) continue;
      out.push({ from: speaker.name, text: fill(line, slots, false), kind: 'say' });
    }
  }

  const usedPhrases = new Set(summary.events.map(e => e.slots['MEM']).filter(Boolean));
  const receipt = pickReceipt(memories, summary.day, byId, rng, usedPhrases);
  if (receipt) out.push(receipt);

  out.push({ from: null, text: `${summary.rations} rations in the stockpile`, kind: 'system' });
  if (summary.sick) out.push({ from: null, text: `${summary.sick} is sick`, kind: 'system' });
  for (const [a, b, n] of summary.hostilePairs.slice(0, 2))
    out.push({ from: null, text: `${a} and ${b} are at ${n}`, kind: 'system' });
  return out;
}

/** Slots available to every line in a thread: each role's name, plus the
 *  card's own extras (the remembered thing, the day it happened). */
function roleSlots(
  ev: DayEvent, byId: Map<VillagerId, Villager>, cast: Villager[], rng: Rng
): Record<string, string> {
  const slots: Record<string, string> = { ...ev.slots };
  for (const [role, id] of Object.entries(ev.roles)) {
    const v = byId.get(id);
    if (v) slots[role.toUpperCase()] = v.name;
  }
  const bystander = pickBystander(ev, cast, rng);
  if (bystander) slots['OTHER'] = bystander.name;
  return slots;
}

function resolveSpeaker(
  role: string, ev: DayEvent, byId: Map<VillagerId, Villager>, cast: Villager[], rng: Rng
): Villager | undefined {
  if (role === 'other') return pickBystander(ev, cast, rng);
  const id = ev.roles[role];
  return id ? byId.get(id) : undefined;
}

/** Someone uninvolved chiming in is what makes a thread feel like a group
 *  rather than a scene between two people. */
function pickBystander(ev: DayEvent, cast: Villager[], rng: Rng): Villager | undefined {
  const involved = new Set(Object.values(ev.roles));
  const rest = cast.filter(v => !involved.has(v.id));
  return rest.length ? rest[Math.floor(rng() * rest.length)] : cast[0];
}

/** One line a day that quotes the Burn Book directly. The difference between
 *  "is annoyed with you" and "has not forgotten the kumquats on day 4" is
 *  the entire product, so it gets a guaranteed slot. */
function pickReceipt(
  memories: readonly Memory[], day: number, byId: Map<VillagerId, Villager>, rng: Rng,
  skip: Set<string | undefined> = new Set()
): Message | null {
  const ripe = memories.filter(m =>
    m.day < day && m.weight > 6 && !skip.has(MEMORY_PHRASE[m.kind]));
  if (!ripe.length) return null;
  const m = ripe[Math.floor(rng() * ripe.length)]!;
  const holder = byId.get(m.holder), about = byId.get(m.about);
  if (!holder || !about) return null;
  const lines = (templates as { grudge: string[] }).grudge;
  const tpl = lines[Math.floor(rng() * lines.length)]!;
  return {
    from: null,
    kind: 'receipt',
    text: fill(tpl, {
      A: holder.name, B: about.name,
      MEM: MEMORY_PHRASE[m.kind] ?? 'it',
      DAY: String(m.day),
      DAYS: plural(Math.max(1, day - m.day), 'day')
    }, false)
  };
}
