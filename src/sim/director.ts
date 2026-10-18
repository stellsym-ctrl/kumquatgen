import { streamFor, type Rng } from '../core/rng.ts';
import type { Villager, VillagerId } from './villager.ts';
import type { Memory } from './memory.ts';
import { Relations, HOSTILE, BONDED } from './relations.ts';
import { ageMemories, remember, refresh, ledgerSize } from './memory.ts';
import { decayRate } from './traits.ts';
import { GENERATORS, STORY_ROLE, type Card, type Ctx, type Option, type CardKind, type FollowUp } from './cards.ts';
import { produce, type Production } from './economy.ts';
import { World } from './world.ts';
import { Threads, type Thread } from './threads.ts';
import { packForTheVoid, encodeTraveller, type CarriedGrievance } from './voidpool.ts';
import { joinIsland, pendingNewcomer, TRAITS, type Pending } from './setup.ts';
import { inherit, snapToTraits } from './traits.ts';
import { CANONICAL } from './names.ts';
import { MAX_POPULATION, CHILDHOOD, FLIP_GAIN } from './cards.ts';
import { tempo } from './traits.ts';
import { Chronicle, observe } from './chronicle.ts';
import { standing as standingOf } from './standing.ts';
import { makeVillager } from './villager.ts';
import { TRAIT_TABLE } from './setup.ts';
import { autoAssign, type Assignment, type Policy } from './sectors.ts';
import { stings } from './jealousy.ts';
import { Bonds, type Bond, type Broken } from './bonds.ts';
import { islandMean, RECENTRE, RECENTRE_DEADBAND, ranked, humiliate, acclaim, shameFrom, earned, SHAME_RELIEF, REDEMPTION_DAYS, DIMINISHED, STANDING_DRIFT, DISGRACE_STICKS, SHAME_DECAY, type Ranked } from './standing.ts';

/* ------------------------------------------------------------------ *
 * The director decides WHICH situation fires and applies the result.
 * It owns no prose and no rendering. Everything it returns is data the
 * UI or a console harness can present however it likes.
 * ------------------------------------------------------------------ */

export const CARDS_PER_DAY = 3;
/** Card repetition across days (D62), measured with tools/repeats.ts. */
export const REPEAT_YESTERDAY = 0.12;
export const REPEAT_TWO_DAYS = 0.7;
/** A generator weight this high means the card is due, not optional. */
export const DUE = 30;
/** A child's evenings, by age in days (D69). Two of each, picked by which
 *  child it is, so siblings do not say the same thing. */
const GROWING: Record<number, [string, string]> = {
  0: ['{C} was born this afternoon. Nobody has asked how, and nobody is going to.',
      '{C} arrived today, already holding a spoon. {P} says this is normal.'],
  1: ['{C} is one day old and has started walking, mostly toward the stores.',
      '{C} is one day old and already has a favourite parent. It is {Q}.'],
  2: ['{C} is two days old and has asked what the kumquat situation is.',
      '{C} is two days old and has opinions about where the fire should be.'],
  3: ['{C} is three days old and wants to know why {A} and {B} do not talk.',
      '{C} is three days old and has started taking sides. Nobody likes which.']
};
/** Day shaping (D66), measured with tools/repeats.ts. */
export const SHAPE_MISSING = 2.5;
export const SHAPE_FILLED = 0.35;
/** Days a scheduled follow-up waits past its due day before it lapses. */
export const FOLLOW_UP_LAPSE = 3;
/** How long an island runs (D33). The recap comes at the end of this day,
 *  or sooner if the island ends itself. */
export const ISLAND_DAYS = 20;
/** Affinity a night stranded together adds, times the pair's tempo. Fast
 *  pairs come back changed; slow ones come back wet (D51). */
export const COVE_PULL = 8;
/** Chance per evening that a denied secret comes out anyway. */
export const EXPOSE_CHANCE = 0.22;

/** What being raised by nobody in particular does to a child's own
 *  contradiction. Circumstance on top of inheritance. */
export const ORPHAN_TENSION = 0.25;

/** Where an idle villager's stress settles, and how much harder work adds.
 *  Cards push stress around on top of this; these set what it returns to. */
export const STRESS_FLOOR = 14;
export const STRESS_SPAN = 38;
/** How much of the gap to the setpoint closes each night. */
export const STRESS_PULL = 0.3;
/** Days a villager can be ill before it kills them.
 *
 *  Raised from 4 for the twenty-day island, and it is not only a difficulty
 *  dial. Illness is the engine of the game's two warmest channels — the
 *  trek is the single largest source of affinity gains and 38% of all
 *  acclaim — so suppressing crises to survive a longer run made the island
 *  meaner and lonelier: settled couples fell from 57% of runs to 15% and
 *  cherished villagers from 26% to 8%. Crises stay frequent. Dying of one
 *  is what got rarer. */
export const DEATH_CLOCK = 7;
/** Memory weight at which an edge stops drifting back toward neutral
 *  entirely. Below it, the ledger only slows the fade. */
export const MEMORY_GRIP = 18;

/* Escalation window. Depth runs 0 at -25 to 0.75 at the clamp. */
/** Peak multiplier at the worst of it. */
export const ESCALATION_MAX = 0.6;
/** Depth at which escalation reaches full strength (~-60). */
export const ESCALATION_PEAK = 0.35;
/** Depth past which it starts fading (~-70). */
export const ESCALATION_SPEND = 0.45;
/** How much further depth it takes to fade away entirely. */
export const ESCALATION_TAPER = 0.3;
/** What a grievance is worth against a relationship that is already gone. */
export const ESCALATION_ABSORB = 0.25;

/** The most one event may move one edge.
 *
 *  No single thing that happens on this island ends a relationship outright.
 *  The Burn Book, escalation and drift are the machinery by which a
 *  friendship dies over days, and that machinery was being bypassed: a
 *  failed medicine trek lands -45 on every refuser, escalation amplified it
 *  to -72, and an edge sitting at -40 went to -97 in one tap — three
 *  quarters of the negative scale in a single step.
 *
 *  Three structural fixes to the SHAPE of the decline (an escalation window,
 *  a chafe floor, a tapered casting selector) all measured as exactly zero,
 *  because they were adjusting the slope of a hill that was being jumped in
 *  one leap. A cap on the step is what the floor pile-up needed.
 *
 *  Negatives only. The warm channel already has its own brakes — a soft
 *  ceiling at TEAMWORK_CEILING and a diminishing approach curve — so
 *  capping gains as well just throttled the trek's gratitude, which is
 *  what bonding runs on, and settled couples fell from 31% of runs to 22%. */
export const MAX_EFFECT_STEP = 26;
export const STARTING_RATIONS = 90;

export interface DayEvent {
  day: number;
  kind: CardKind;
  title: string;
  choice: string;
  outcome: string;
  cast: VillagerId[];
  /** Everything the evening report needs to write the thread. */
  threadKey: string;
  roles: Record<string, VillagerId>;
  slots: Record<string, string>;
}

/** Two ways to lose, and they want different fixes from the player. */
export type GameOver = 'starvation' | 'death' | 'killed' | null;

export interface HostilePair {
  a: string;
  b: string;
  /** Mutual floor, clamped at -100. */
  affinity: number;
  /** Unclamped sum of grievance in the Burn Book. This is what ranks them. */
  grievance: number;
}

export interface DaySummary {
  day: number;
  events: DayEvent[];
  rations: number;
  /** Ranked by accumulated grievance, worst first. */
  hostilePairs: HostilePair[];
  production: Production;
  sick: string | null;
  /** Children who grew up tonight. */
  matured: string[];
  /** Things the island noticed tonight that no card decided: who came back
   *  from the cove, a secret that got out, an ultimatum that lapsed. */
  beats: string[];
  /** Unfinished stories, and the ones whose clock just ran out. */
  threads: Thread[];
  /** A concealed knife and how far the grudge behind it has got. The dread
   *  of this arc lives in the evening report rather than in a card of its
   *  own, and the way out is the mediation card that already exists. */
  knifeWatch: { holder: string; target: string; grievance: number } | null;
  expiredThreads: Thread[];
  /** Couples standing at the end of the day. */
  bonds: Bond[];
  /** Couples who have held long enough to count — what procreation reads. */
  settled: Bond[];
  /** Couples who ended today. */
  brokeUp: Broken[];
  /** What the island thinks of each villager, best first. */
  standings: Ranked[];
  gameOver: GameOver;
  /** The last evening of the run: lost, or lasted ISLAND_DAYS. */
  final: boolean;
}

export interface DirectorState {
  day: number;
  rations: number;
  sickId: VillagerId | null;
  sickDays: number;
  cardsToday: number;
  log: DayEvent[];
}

export class Director {
  readonly state: DirectorState = {
    day: 1, rations: STARTING_RATIONS, sickId: null, sickDays: 0, cardsToday: 0, log: []
  };
  private memories: Memory[] = [];
  private recent: CardKind[] = [];
  /** The day each kind last played, and who it was about (D62). Yesterday's
   *  kind is damped hard today, and a kind's next card prefers other people. */
  private lastDay = new Map<CardKind, number>();
  private lastCastOf = new Map<CardKind, VillagerId[]>();
  /** Cards earlier choices have scheduled (D62). */
  private followUps: FollowUp[] = [];
  private recentCast: VillagerId[] = [];
  /** Consecutive solid days, per villager. The redemption streak. */
  private goodDays = new Map<VillagerId, number>();
  /** Cleared each dawn. Mediators and trekkers do not farm. */
  private offWork = new Set<VillagerId>();
  /** What has been built and what is in effect. */
  readonly world = new World();
  /** Who is a couple, since when, and who stopped being one. */
  readonly bonds = new Bonds();
  /** Unfinished stories. */
  readonly threads = new Threads();
  /** The morning assignment. Persists until changed, so an untouched
   *  morning costs the player nothing — which is a claim the opening
   *  assignment has to actually honour. See the constructor. */
  assignment: Assignment;

  // Written out rather than as constructor parameter properties: Node's
  // strip-only TypeScript mode cannot transform those, and the harnesses
  // run with no transpiler installed.
  private readonly cast: Villager[];
  private readonly rel: Relations;
  private readonly rng: Rng;
  /** Kept so presentation can derive its own stream without touching this one. */
  readonly seed: number;

  constructor(cast: Villager[], rel: Relations, rng: Rng, seed: number) {
    this.cast = cast;
    this.rel = rel;
    this.rng = rng;
    this.seed = seed;
    // 'smart', not 'spread'. Spreading is a reasonable thing for a PLAYER
    // to choose — it leaves the good ground half-worked but keeps everyone
    // apart — yet as the game's opening state it is strictly dominated.
    // Six villagers ring-filled across five sectors leaves the dock crewed
    // by one, the dock needs two, and a sector below its minimum produces
    // nothing: measured over 300 runs it idled somebody in 100% of them and
    // cost 5.1 of the island's 18 daily rations. A player who taps straight
    // through their first morning should not be quietly down a quarter of
    // the harvest. Found by the morning screen reporting +4.6 for moving
    // anybody onto the dock — the preview auditing its own default.
    this.assignment = autoAssign(cast, rel, 'smart');
  }

  /** Villagers not in camp: gone missing, walked out. Derived from the
   *  threads so there is no second source of truth to fall out of step. */
  get away(): VillagerId[] {
    return [...this.threads.awayNow(), ...this.exiled];
  }

  /** Villagers too young to work, be cast, or have a reputation. An island
   *  has no opinion of a baby yet. */
  get children(): VillagerId[] {
    return this.cast.filter(v => v.maturesOn !== null).map(v => v.id);
  }

  /** The adults in camp: who can work, be cast in a situation, and be
   *  judged. The safe roster is the default for the same reason it is for
   *  `away` — generators build their supporting casts off this list, and
   *  remembering to filter is not a strategy. */
  get present(): Villager[] {
    const gone = this.away, kids = this.children;
    return this.cast.filter(v => !gone.includes(v.id) && !kids.includes(v.id));
  }

  /** Everybody grown up, here or not. The social systems run on this:
   *  drift, jealousy, standing and acclaim are all things that happen
   *  BETWEEN people, and a child is not a party to any of them yet.
   *
   *  An adult who is away still drifts — a secluded villager's
   *  relationships decaying is the whole reason returning is urgent — so
   *  this is not the same list as `present`. Without the distinction,
   *  children accumulated memories and relationships overnight and the
   *  grudge card started casting a four-day-old. */
  get adults(): Villager[] {
    const kids = this.children;
    return this.cast.filter(v => !kids.includes(v.id));
  }

  /** Everybody in camp, children included. For the things that are about
   *  the camp rather than about the workforce. */
  get inCamp(): Villager[] {
    const gone = this.away;
    return this.cast.filter(v => !gone.includes(v.id));
  }

  /** Who is carrying a child today. One parent per child, the one with less
   *  to lose: minding costs output, so it should fall on whoever the island
   *  can most afford to have distracted. */
  get minders(): VillagerId[] {
    const out: VillagerId[] = [];
    for (const kid of this.cast.filter(v => v.maturesOn !== null)) {
      const folks = (kid.parents ?? []).map(id => this.cast.find(v => v.id === id))
        .filter((v): v is Villager => !!v && !this.away.includes(v.id) && v.maturesOn === null)
        .sort((a, b) => a.axes.effort - b.axes.effort);
      const minder = folks[0] ?? this.present[0];
      if (minder && !out.includes(minder.id)) out.push(minder.id);
    }
    return out;
  }

  /** Move one villager. Everything else stays where it was. */
  assign(villager: VillagerId, sector: Assignment[string]): void {
    this.assignment[villager] = sector;
  }

  /** The one-tap morning button. */
  autoAssign(policy: Policy = 'smart'): void {
    this.assignment = autoAssign(this.present, this.rel, policy);
  }

  /** What tonight's harvest looks like if the day ended on this assignment.
   *
   *  `produce` is pure, so the morning screen can call this on every tap and
   *  show the cost of a placement before the player commits to it. It lives
   *  here rather than in the UI because assembling the opts — who is away,
   *  who is minding a child, who is not eating — is the Director's knowledge,
   *  and a second copy of that list in the UI would drift from this one.
   *
   *  It is a projection, not a promise: three cards have yet to be played,
   *  and any one of them can move somebody's stress, standing or affections
   *  before the harvest is actually counted. */
  preview(): Production {
    return produce(this.cast, this.rel, {
      offWork: this.offWork, sick: this.state.sickId, away: this.away,
      children: this.children, minders: this.minders,
      notEating: this.notEating,
      assignment: this.assignment, world: this.world
    });
  }

  /** The villagers whose yield the economy will actually count tonight.
   *
   *  Derived from `produce` rather than rebuilt from the same four
   *  conditions, because this is the second place that question gets asked
   *  and the first place a second copy would go wrong. It already did: the
   *  morning screen warned that "Marcus and Otto are at -53 and both in The
   *  Fields" on a day Otto was sick in his hammock. A sick villager is not
   *  standing beside anyone, so the economy applied no feud penalty and the
   *  warning described a fight that was not happening. */
  get atWork(): Villager[] {
    const idle = new Set(this.preview().yields
      .filter(y => y.reason !== 'worked' && y.reason !== 'feud')
      .map(y => y.villager));
    return this.present.filter(v => !idle.has(v.id));
  }

  /** Who the player may move this morning, and who is merely listed.
   *  The screen needs the second group too — an absent villager the player
   *  cannot find is a bug report, an absent villager with a reason beside
   *  their name is a story. */
  get benched(): Array<{ villager: Villager; why: string }> {
    const out: Array<{ villager: Villager; why: string }> = [];
    for (const v of this.cast) {
      if (this.children.includes(v.id)) { out.push({ villager: v, why: 'a child' }); continue; }
      const t = this.threads.active().find(x => x.subject === v.id);
      if (t) out.push({ villager: v, why: t.kind === 'missing' ? 'missing' : 'keeping away' });
      else if (this.exiled.includes(v.id)) out.push({ villager: v, why: 'gone' });
      else if (v.id === this.state.sickId) out.push({ villager: v, why: 'sick' });
      else if (this.offWork.has(v.id)) out.push({ villager: v, why: 'not working' });
    }
    return out;
  }

  /** Away and fending for themselves: walked out, or sitting out a storm at
   *  the cove. A missing villager still eats — nobody has noticed. */
  private get notEating(): VillagerId[] {
    return [...this.threads.active('seclusion'), ...this.threads.active('cove')].map(t => t.subject);
  }

  private by = (id: VillagerId): Villager => {
    const v = this.cast.find(x => x.id === id);
    if (!v) throw new Error(`no villager ${id}`);
    return v;
  };

  private ctx(): Ctx {
    return {
      day: this.state.day,
      rng: this.rng,
      cast: this.present,
      roster: this.cast,
      rel: this.rel,
      memories: this.memories,
      rations: this.state.rations,
      sickId: this.state.sickId,
      world: this.world,
      assignment: this.assignment,
      recentCast: this.recentCast,
      avoid: [],
      due: kind => this.followUps.find(f => f.kind === kind && f.due <= this.state.day
        && Object.values(f.roles).every(id => this.present.some(v => v.id === id))),
      threads: this.threads,
      away: this.away,
      pending: () => this.pending(),
      orphans: () => this.orphans(),
      settled: () => this.bonds.qualifying(this.state.day)
        .filter(b => !this.away.includes(b.a) && !this.away.includes(b.b)),
      by: this.by
    };
  }

  /** Weighted pick, with a penalty for anything seen in the last two cards.
   *  Repetition is what makes a systemic game feel small. */
  nextCard(): Card {
    const c = this.ctx();
    // Already played today. The two-back damping is 0.3 rather than 0, which
    // is right ACROSS days — a grudge should be able to resurface the day
    // after next — but a day is three cards shown together, and 7.6% of them
    // were serving the same kind twice. The sickness card is titled
    // "<name> is sick" whatever the state behind it, so the player read the
    // identical headline twice in one evening and the game looked broken.
    const today = this.state.log.map(e => e.kind);

    const weigh = (excludeToday: boolean) => GENERATORS
      .map(gen => {
        let w = gen.weight(c);
        // The card just played cannot play again; the one before it is damped.
        if (gen.kind === this.recent[0]) w = 0;
        else if (this.recent.includes(gen.kind)) w *= 0.3;
        // A crisis outranks the damping, but still cannot play twice running.
        if (gen.kind === 'sickness' && gen.kind !== this.recent[0]) w = gen.weight(c);
        // ...and not even a crisis gets to be today's headline twice.
        if (excludeToday && today.includes(gen.kind)) w = 0;
        // Across days (D62): yesterday's kinds step back so the player does
        // not read the same question on consecutive evenings. A card that is
        // DUE (weight 30+: a crisis, or the next beat of a running arc) is
        // exempt — a thread must be able to continue the day after.
        const ago = c.day - (this.lastDay.get(gen.kind) ?? -99);
        if (gen.weight(c) < DUE && gen.kind !== 'sickness') w *= ago === 1 ? REPEAT_YESTERDAY : ago === 2 ? REPEAT_TWO_DAYS : 1;
        // A day's shape (D66): a role nobody has filled today is favoured,
        // a role already filled steps back. Due cards are untouched.
        if (gen.weight(c) < DUE) {
          const roles = today.map(k => STORY_ROLE[k]);
          w *= roles.includes(STORY_ROLE[gen.kind]) ? SHAPE_FILLED : SHAPE_MISSING;
        }
        if (gen.from !== undefined && c.day < gen.from) w = 0;
        if (gen.until !== undefined && c.day > gen.until) w = 0;
        return { gen, w };
      })
      .filter(x => x.w > 0);

    // Soft, not hard: on a quiet island only a handful of generators have any
    // weight at all, and an empty pool here would throw rather than repeat.
    const pool = weigh(true).length ? weigh(true) : weigh(false);

    const total = pool.reduce((n, x) => n + x.w, 0);
    let roll = this.rng() * total;
    const chosen = pool.find(x => (roll -= x.w) <= 0) ?? pool[0]!;
    this.recent = [chosen.gen.kind, ...this.recent].slice(0, 2);
    c.avoid = this.lastCastOf.get(chosen.gen.kind) ?? [];
    const card = chosen.gen.build(c);
    // A follow-up is spent the moment it is dealt.
    const spent = c.due(card.kind);
    if (spent) this.followUps.splice(this.followUps.indexOf(spent), 1);
    this.lastDay.set(card.kind, c.day);
    this.lastCastOf.set(card.kind, card.cast.slice(0, 2));
    return card;
  }

  choose(card: Card, optionId: string): DayEvent {
    const opt = card.options.find(o => o.id === optionId) ?? card.options[0]!;
    this.apply(opt);
    if (opt.followUp) this.followUps.push({ kind: opt.followUp.kind, roles: opt.followUp.roles,
      ...(opt.followUp.slots ? { slots: opt.followUp.slots } : {}),
      due: this.state.day + opt.followUp.inDays, from: { kind: card.kind, option: opt.id, day: this.state.day } });
    if (opt.kills) this.killer = card.roles.holder ?? null;
    if (opt.exiles && this.exiled.includes(opt.exiles) && card.kind === 'ultimatum' && card.roles.holder)
      this.demandedBy.set(opt.exiles, card.roles.holder);
    if (card.kind === 'knife' && card.roles.finder && card.roles.target)
      this.knife = { day: this.state.day, finder: card.roles.finder, target: card.roles.target,
        hidden: opt.id !== 'tell', cameOut: null };
    if (card.kind === 'reckoning' && this.knife) this.knife.cameOut = this.state.day;
    // Keep roughly two cards' worth of casting history.
    this.recentCast = [...card.cast, ...this.recentCast].slice(0, 8);
    const ev: DayEvent = {
      day: this.state.day,
      kind: card.kind,
      title: card.title,
      choice: opt.label,
      outcome: opt.outcome,
      cast: card.cast,
      threadKey: opt.threadKey ?? `${card.kind}.${opt.id}`,
      roles: card.roles,
      slots: card.slots ?? {}
    };
    this.state.log.push(ev);
    this.state.cardsToday++;
    return ev;
  }

  /** A grievance against someone you already resent lands harder. Real
   *  fallings-out accelerate; a flat -15 feels the same at -10 and at -40.
   *
   *  Repair stays linear, deliberately. A relationship past about -70 is
   *  effectively unrecoverable, which makes exile to The Void the mechanical
   *  answer to a dead relationship rather than endless mediation. */
  private static readonly ESCALATION_FLOOR = -25;
  private static escalate(current: number, delta: number): number {
    if (delta >= 0) return delta;
    // The other end of the same idea: betrayal cuts deeper than insult.
    // Nothing in the game could take a high affinity down, so a bond was
    // the one safe thing on the island and a pair that reached the ceiling
    // stayed there. Now the closer two people are, the more a grievance
    // between them costs — which is what makes the fall worth watching.
    if (current > BONDED) return delta * Math.min(1.5, 1 + (current - BONDED) / 80);
    // Only a real grievance accelerates. Escalating every mildly negative
    // pair just makes the whole island decay at once, which produces four
    // shallow feuds instead of one deep one.
    if (current > Director.ESCALATION_FLOOR) return delta;
    // A WINDOW, not a ramp. Escalation used to climb all the way to the
    // clamp, which is a second accelerator pointed at the floor: over twenty
    // days 18% of all pairs ended jammed between -100 and -80, five of them
    // at once, and the depth gap between the worst pair and the third-worst
    // collapsed to 15. That reads as a uniformly hostile island rather than
    // as one feud.
    //
    // It now peaks around -60 and fades after. A relationship at -85 has
    // nothing left to lose, so a fresh grievance lands LESS hard, not more.
    // The story is in the fall, not in the basement.
    const depth = (-current - 25) / 100;              // 0 at -25, 0.75 at -100
    const ramp = Math.min(1, depth / ESCALATION_PEAK);
    const spent = Math.min(1, Math.max(0, (depth - ESCALATION_SPEND) / ESCALATION_TAPER));
    // Past the taper it drops BELOW 1: you cannot take what is not there.
    // This is the law the floor pile-up actually needed. The biggest blow in
    // the game is a failed medicine trek, which lands -45 on every refuser —
    // and a refuser is by definition somebody who already hates the patient,
    // so the largest effect in the game was systematically aimed at the
    // deadest edges, at -1.07 affinity per edge-day. Tapering the selector
    // did nothing because the selector was never choosing them.
    return delta * ((1 + ESCALATION_MAX * ramp) * (1 - spent) + ESCALATION_ABSORB * spent);
  }

  private apply(o: Option): void {
    for (const e of o.effects) {
      const current = this.rel.get(e.from, e.to).affinity;
      const scaled = Director.escalate(current, e.affinity);
      const capped = scaled < 0 ? Math.max(scaled, -MAX_EFFECT_STEP) : scaled;
      this.rel.nudge(e.from, e.to, capped, e.respect);
    }
    this.state.rations = Math.max(0, this.state.rations + o.rations);
    for (const [id, amount] of o.stress) {
      const v = this.by(id);
      v.stress = Math.max(0, Math.min(100, v.stress + amount));
    }
    for (const id of o.offWork ?? []) this.offWork.add(id);
    if (o.world) this.world.apply(o.world, this.state.day);
    if (o.thread) this.threads.apply(o.thread, this.state.day);
    if (o.cures) this.cure();
    if (o.arrival) this.arrive(o.arrival);
    if (o.kills) this.killed = o.kills;
    if (o.born) this.beget(o.born[0], o.born[1]);
    if (o.adopts) this.adoptChild(o.adopts.child, o.adopts.by);
    if (o.flips) this.flip(o.flips);

    if (o.exiles && this.canExile(o.exiles).ok) this.exile(o.exiles, 'Kumquat');
    if (o.humiliates) this.humiliate(o.humiliates.subject, o.humiliates.severity);
    if (o.acclaims) this.acclaim(o.acclaims.subject, o.acclaims.severity);
    for (const m of [o.memory, o.alsoMemory, ...(o.moreMemories ?? [])]) {
      if (!m) continue;
      // Decay is read off the holder's axes, never authored per event.
      remember(this.memories, { ...m, decay: decayRate(this.by(m.holder).axes) },
        ledgerSize(this.cast.length));
    }
  }

  /** Who was standing there when it happened. The sector, not the cast:
   *  a humiliation in front of one person is not a humiliation. */
  witnessesFor(subject: VillagerId): VillagerId[] {
    const where = this.assignment[subject];
    return this.present
      .filter(v => v.id !== subject && this.assignment[v.id] === where)
      .map(v => v.id);
  }

  private humiliate(subject: VillagerId, severity: number): void {
    const saw = this.witnessesFor(subject);
    // Children are not social actors: they neither judge nor are
    // remembered (CLAUDE.md — keep them out of the memory writers).
    const witnesses = this.adults.filter(v => v.id !== subject).map(v => v.id);
    for (const h of humiliate(this.adults, this.rel, subject, saw, severity))
      this.rel.nudge(h.witness, h.subject, 0, -h.loss);

    const v = this.by(subject);
    v.shame = Math.max(0, Math.min(100,
      v.shame + shameFrom(v, saw, this.cast.length, severity)));

    // They remember who was there. Same loop as jealousy: the event plants
    // the memory, the grudge card delivers it later.
    for (const w of witnesses)
      refresh(this.memories,
        { day: this.state.day, holder: subject, about: w, kind: 'humiliation',
          weight: -(6 + 14 * severity), decay: decayRate(v.axes) }, 28);
  }

  /** Credit for a cost borne for everybody else. */
  private acclaim(subject: VillagerId, severity: number): void {
    const saw = this.witnessesFor(subject);
    for (const a of acclaim(this.adults, this.rel, subject, saw, severity))
      this.rel.nudge(a.witness, a.subject, 0, a.gain);
    // A debt the island owes them, on the credit side of the ledger, so the
    // evening report can name it and drift cannot quietly erase it.
    for (const w of this.adults) {
      if (w.id === subject) continue;
      refresh(this.memories,
        { day: this.state.day, holder: w.id, about: subject, kind: 'owed',
          weight: 5 + 10 * severity, decay: decayRate(w.axes) }, 22);
    }
  }

  get dayComplete(): boolean { return this.state.cardsToday >= CARDS_PER_DAY; }

  endDay(): DaySummary {
    const s = this.state;
    const production = produce(this.cast, this.rel, {
      offWork: this.offWork, sick: s.sickId, away: this.away,
      children: this.children, minders: this.minders,
      notEating: this.notEating,
      assignment: this.assignment, world: this.world
    });
    s.rations = Math.max(0, Math.round(s.rations + production.net));

    // A good day's work together is worth as much as a favour, and it leaves
    // a trace so it does not drift away by morning.
    for (const { from, to, gain } of production.teamwork) {
      this.rel.nudge(from, to, gain, 2);
      refresh(this.memories,
        { day: s.day, holder: from, about: to, kind: 'teamwork', weight: 9,
          decay: decayRate(this.by(from).axes) }, 26);
    }
    // What the bond costs everyone outside it. Applied after teamwork so a
    // couple's good day and the resentment it earns land on the same night.
    for (const sting of stings(this.adults, this.rel)) {
      this.rel.nudge(sting.from, sting.to, -sting.amount, 0);
      refresh(this.memories,
        { day: s.day, holder: sting.from, about: sting.to,
          kind: sting.beloved ? 'overlooked' : 'sidelined',
          // Deliberately heavier than the nudge. The nightly sting is a
          // trickle and trickles wash out; what makes a feud legible is the
          // grudge card, and that only casts from memories past its ripeness
          // bar. Jealousy is the cause, the card is the delivery.
          weight: -(8 + sting.amount * 3),
          decay: decayRate(this.by(sting.from).axes) }, 30);
    }

    // A visibly good day buys standing back from the people who watched it.
    // The only route up from disgrace, because waiting it out is deliberately
    // not one.
    for (const y of production.yields) {
      const v = this.by(y.villager);
      const ratio = y.reason === 'worked' && y.expected > 0 ? y.potential / y.expected : 0;
      // A solid day for them, not an exceptional one by island standards.
      const solid = ratio >= 0.85;
      // A day they never got to work does not break the streak, it just
      // does not advance it. Low-standing villagers were not working at
      // all on 38% of their days — off on a trek, sick, or on an
      // understaffed sector — so resetting on those made a three-day run
      // nearly unreachable for reasons that had nothing to do with them.
      const prev = this.goodDays.get(v.id) ?? 0;
      const run = solid ? prev + 1 : ratio > 0 ? 0 : prev;
      this.goodDays.set(v.id, run);
      if (solid) v.shame = Math.max(0, v.shame - SHAME_RELIEF * Math.min(1, ratio));
      if (run < REDEMPTION_DAYS) continue;
      // The streak pays out and starts again.
      this.goodDays.set(v.id, 0);
      for (const e of earned(this.adults, this.rel, v, this.witnessesFor(v.id), ratio))
        this.rel.nudge(e.witness, e.subject, 0, e.gain);
    }

    // Children grow up. They arrive with relationships already — four days
    // of being carried around a small island — so this is not joinIsland.
    const matured: string[] = [];
    for (const v of this.cast) {
      if (v.maturesOn === null || s.day < v.maturesOn) continue;
      v.maturesOn = null;
      matured.push(v.name);
    }

    // A clock running out is a beat, so the director decides what it costs.
    // Nobody found them in time: being stuck at the bottom of an embankment
    // stops being an inconvenience.
    const beats: string[] = [];
    // Four days from birth to grown, played as the joke it is (D69): every
    // evening says how a child is getting on, in a tone that refuses to
    // find any of this strange.
    for (const v of this.cast) {
      if (v.maturesOn === null) continue;
      const age = s.day - (v.maturesOn - CHILDHOOD), line = GROWING[age]?.[(Number(v.id.slice(1)) || 0) % 2];
      if (!line) continue;
      const [pa, pb] = (v.parents ?? []).map(id => this.cast.find(x => x.id === id)?.name ?? 'someone');
      const feud = this.hostilePairs()[0];
      beats.push(line.replace(/\{C\}/g, v.name).replace(/\{P\}/g, pa ?? 'nobody').replace(/\{Q\}/g, pb ?? 'nobody')
        .replace(/\{A\}/g, feud?.a ?? pa ?? 'everyone').replace(/\{B\}/g, feud?.b ?? pb ?? 'everyone'));
    }
    this.coveNight();
    const expired = this.threads.tick(s.day);
    for (const t of expired) if (t.kind === 'cove' && !t.state.mirror) beats.push(this.coveReturn(t, s.day));
    beats.push(...this.tidyArcs(s.day));
    for (const t of expired) {
      if (t.kind !== 'missing' || t.state.hurt) continue;
      this.threads.apply([{ op: 'set', kind: 'missing', subject: t.subject, key: 'hurt', value: true }], s.day);
      const v = this.by(t.subject);
      v.stress = Math.min(100, v.stress + 40);
      // They come back into camp, badly hurt, and the illness clock starts.
      this.threads.apply([{ op: 'close', kind: 'missing', subject: t.subject }], s.day);
      if (!s.sickId) { s.sickId = t.subject; s.sickDays = 0; }
      // And they know exactly who did not come.
      for (const o of this.cast) {
        if (o.id === t.subject) continue;
        refresh(this.memories,
          { day: s.day, holder: t.subject, about: o.id, kind: 'nobodycame',
            weight: -26, decay: decayRate(v.axes) }, 34);
        this.rel.nudge(t.subject, o.id, -18, -8);
      }
    }

    this.offWork.clear();
    // After every affinity change today, so a bond's start date is the day
    // the island could first see it.
    this.bonds.tick(s.day, this.cast, this.rel);
    this.world.tick(s.day);
    // A follow-up nobody could deal (someone away, or the day full) lapses.
    this.followUps = this.followUps.filter(f => s.day <= f.due + FOLLOW_UP_LAPSE);
    this.memories = ageMemories(this.memories);
    this.drift();
    this.standingDrift();

    // Stress drifts up for the overworked and down for everyone else.
    // Shame does not: a quiet day does nothing for it, because it is social
    // and only being seen succeeding clears it. It fades, slowly, and more
    // slowly for the villagers who most needed people to be watching.
    for (const v of this.cast) {
      // Stress settles rather than ramps. It used to be +4 a day for anyone
      // working hard and -5 for everyone else, which is an equilibrium only
      // by accident of run length: a high-effort villager reached about 48
      // by day twelve and pinned at 100 by day twenty, leaving them at
      // permanent illness risk. The game was quietly balanced for a
      // twelve-day island. A setpoint is length-independent.
      const target = STRESS_FLOOR + STRESS_SPAN * Math.max(0, v.axes.effort);
      v.stress = Math.max(0, Math.min(100, v.stress + (target - v.stress) * STRESS_PULL));
      const fade = SHAME_DECAY * (1 - 0.45 * Math.max(0, v.axes.attention));
      v.shame = Math.max(0, v.shame - fade);
    }

    // Illness: starvation and sustained stress, not a dice roll out of nowhere.
    if (!s.sickId) {
      const risk = this.cast
        .map(v => ({ v, r: v.stress / 100 + (s.rations < 40 ? 0.35 : 0) }))
        .filter(x => x.r > 0.6)
        .sort((a, b) => b.r - a.r)[0];
      if (risk && this.rng() < risk.r * 0.5) { s.sickId = risk.v.id; s.sickDays = 0; }
    } else {
      s.sickDays++;
    }

    const summary: DaySummary = {
      day: s.day,
      events: [...s.log],
      rations: s.rations,
      hostilePairs: this.hostilePairs(),
      production,
      sick: s.sickId ? this.by(s.sickId).name : null,
      matured,
      beats,
      knifeWatch: this.knifeWatch(),
      threads: this.threads.active(),
      expiredThreads: expired,
      bonds: this.bonds.all(),
      settled: this.bonds.qualifying(s.day),
      brokeUp: this.bonds.broke,
      standings: ranked(this.adults, this.rel),
      gameOver: this.killed ? 'killed'
        : s.sickDays >= DEATH_CLOCK ? 'death'
        : s.rations === 0 ? 'starvation' : null,
      final: false
    };
    summary.final = summary.gameOver !== null || s.day >= ISLAND_DAYS;
    if (summary.gameOver === 'death') this.diedOfIllness = s.sickId;

    // Tonight, as the recap will remember it. After everything above has
    // moved, so the evening it records is the evening the report shows.
    const camp = new Set(this.inCamp.map(v => v.id));
    this.chronicle.record(observe(s.day, this.adults.filter(v => camp.has(v.id)),
      this.children.filter(id => camp.has(id)).length, this.rel));

    s.day++; s.cardsToday = 0; s.log = [];
    return summary;
  }

  /** Feelings fade, but grievances do not.
   *
   *  The Burn Book already decays; affinity did not, so twelve days of
   *  negatives made every pair hostile regardless of what the player did,
   *  and one real feud was indistinguishable from four shallow ones. A pair
   *  with no live memory between them drifts back toward neutral at a rate
   *  set by the holder's loyalty: the disloyal forget fastest. A pair that
   *  keeps refreshing its memories never drifts, which is what lets a single
   *  feud stay sharp while the background noise washes out. */
  private drift(): void {
    for (const a of this.adults) for (const b of this.adults) {
      if (a === b) continue;
      const { affinity } = this.rel.get(a.id, b.id);
      if (affinity === 0) continue;
      // How hard the ledger holds this edge in place. It used to be
      // all-or-nothing — ANY memory blocked drift completely — so a
      // teamwork credit of weight 3 pinned a pair as firmly as a grudge of
      // -40. Once the Burn Book was big enough not to saturate, almost
      // every edge held some trace, nothing drifted anywhere, and the
      // island went uniformly hostile: 5.2 feuds at the end with a depth
      // gap of 17. Washing out the background noise while one real feud
      // stays sharp is the entire difference between a story and mush.
      const live = this.memories
        .filter(m => m.holder === a.id && m.about === b.id)
        .reduce((n, m) => Math.max(n, Math.abs(m.weight)), 0);
      const grip = Math.min(1, live / MEMORY_GRIP);
      const rate = (3.0 + 3.0 * ((1 - a.axes.loyalty) / 2)) * (1 - grip);
      if (rate <= 0) continue;
      const step = Math.min(Math.abs(affinity), rate) * (affinity > 0 ? -1 : 1);
      this.rel.nudge(a.id, b.id, step, 0);
    }
  }

  /** A reputation nobody is maintaining fades toward unremarkable.
   *
   *  Toward DIMINISHED, not toward the island's average: drifting everyone
   *  toward the mean is mean-preserving, so it compressed the spread and
   *  left the inflation untouched — the island's opinion of its members
   *  still rose every day of every run. Nobody remembers what you did last
   *  week is both the better fiction and the only version that stops
   *  standing from being a one-way accumulation. */
  private standingDrift(): void {
    for (const v of this.adults) {
      for (const o of this.adults) {
        if (o === v) continue;
        const r = this.rel.get(o.id, v.id).respect;
        if (Math.abs(r - DIMINISHED) < 0.5) continue;
        const rate = r < DIMINISHED ? STANDING_DRIFT * DISGRACE_STICKS : STANDING_DRIFT;
        const step = Math.sign(DIMINISHED - r) * Math.min(Math.abs(r - DIMINISHED), rate);
        this.rel.nudge(o.id, v.id, 0, step);
      }
    }
    this.recentre();
  }

  /** Take back a share of the island's excess regard, uniformly.
   *
   *  Uniformly is the whole point: the same number comes off every edge, so
   *  every rank and every gap between villagers is untouched and only the
   *  centre of gravity moves. It makes the scale self-correcting rather than
   *  balanced by hand — the respect flows run at 1.02 : 1 and the mean used
   *  to ride that 2% residual upward all run. */
  private recentre(): void {
    const excess = islandMean(this.adults, this.rel);
    if (Math.abs(excess) < RECENTRE_DEADBAND) return;
    const step = -excess * RECENTRE;
    for (const a of this.adults) for (const b of this.adults)
      if (a !== b) this.rel.nudge(a.id, b.id, 0, step);
  }

  /** Cured when the trek succeeds — the sickness card's effects are the signal. */
  cure(): void { this.state.sickId = null; this.state.sickDays = 0; }

  /** Accumulated grievance between a pair, both directions, unclamped.
   *
   *  Affinity is clamped at -100 and a fifth of all pairs end up pressed
   *  against it, so as a way of telling feuds apart it is lossy exactly
   *  where it matters: among the island's hostile pairs the gap between the
   *  worst and the third-worst is 13 points. The Burn Book is not clamped,
   *  and the same comparison there is 140 points, with the top pair holding
   *  51% of all the grievance on the island. The information was never
   *  missing. It was being read off the wrong field. */
  grievanceWeight(a: VillagerId, b: VillagerId): number {
    return this.memories
      .filter(m => (m.holder === a && m.about === b) || (m.holder === b && m.about === a))
      .reduce((n, m) => n + (m.weight < 0 ? -m.weight : 0), 0);
  }

  /** Every pair past HOSTILE, ranked by how much history they have, not by
   *  how far the clamp let their affinity fall. Ranking by affinity picked
   *  the same feud as this one only 52% of the time. */
  /** The smallest island the arithmetic still works on. Below five, the
   *  co-location that makes relationships cost food stops being forced. */
  static readonly MIN_ISLAND = 5;

  /** Can this villager be sent to The Void? */
  canExile(id: VillagerId): { ok: true } | { ok: false; reason: string } {
    if (this.present.length <= Director.MIN_ISLAND)
      return { ok: false, reason: 'Any smaller and the island cannot work the ground.' };
    if (!this.cast.some(v => v.id === id))
      return { ok: false, reason: 'Nobody by that name is here.' };
    if (this.state.sickId === id)
      return { ok: false, reason: 'Not while they are ill.' };
    return { ok: true };
  }

  /** What they take with them: their heaviest grievances, as names rather
   *  than ids, because the people they are about stay here. */
  private baggage(id: VillagerId): CarriedGrievance[] {
    const out: CarriedGrievance[] = [];
    const seen = new Set<string>();
    // Distinct grudges, not the same one three times. Three slots is the
    // whole budget, and "kumquats (Dev), kumquats (Dev), sidelined (Bea)"
    // spends two of them saying nothing new.
    for (const m of [...this.memories]
      .filter(m => m.holder === id && m.weight < -6)
      .sort((a, b) => a.weight - b.weight)) {
      const key = `${m.kind}:${m.about}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: m.kind, about: this.by(m.about).name, weight: Math.round(m.weight) });
      if (out.length === 3) break;
    }
    return out;
  }

  /** Exile. The mechanical answer to a relationship that cannot be repaired,
   *  and the only way the pool ever fills.
   *
   *  The island does not agree about it. Everyone's edge moves by their OWN
   *  prior affinity, so the people who liked them resent the decision and
   *  the people who did not are relieved — the same split seclusion uses,
   *  and it falls out of existing state rather than being authored. */
  exile(id: VillagerId, originIsland: string): { code: string; left: string } {
    const gate = this.canExile(id);
    if (!gate.ok) throw new Error(gate.reason);
    const v = this.by(id);
    const traveller = packForTheVoid(v, this.baggage(id), originIsland);

    for (const o of this.cast) {
      if (o.id === id) continue;
      const felt = this.rel.get(o.id, id).affinity;
      if (felt > 20) {
        this.rel.nudge(o.id, id, 0, -8);
        o.stress = Math.min(100, o.stress + 12);
        refresh(this.memories,
          { day: this.state.day, holder: o.id, about: id, kind: 'sentaway',
            weight: -(8 + felt / 6), decay: decayRate(o.axes) }, 30);
      } else if (felt < -20) {
        o.stress = Math.max(0, o.stress - 10);
      }
    }

    v.lineage = traveller.lineage;
    this.exiled.push(id);
    this.threads.apply([{ op: 'close', kind: 'seclusion', subject: id }], this.state.day);
    this.bonds.tick(this.state.day, this.present, this.rel);
    const code = encodeTraveller(traveller);
    this.sent.push(code);
    return { code, left: v.name };
  }

  /** Somebody was killed on this island. The run is over, and it ended
   *  because of a choice rather than through neglect — which is the only
   *  ending in the game that does. */
  /** A debt changes hands (the favour). `paid` settles it; `grievance`
   *  turns the debtor's gratitude into the creditor's grudge about the very
   *  same event — "after everything" — so the Burn Book quotes the walk or
   *  the shift as a wrong now, not a kindness. */
  private flip(f: NonNullable<Option['flips']>): void {
    const i = this.memories.findIndex(m => m.holder === f.holder && m.about === f.about && m.kind === f.kind && m.weight > 0);
    if (i < 0) return;
    const [m] = this.memories.splice(i, 1);
    if (f.to === 'paid') return;
    remember(this.memories, {
      day: this.state.day, holder: f.about, about: f.holder, kind: m!.kind,
      weight: -Math.abs(m!.weight) * FLIP_GAIN, decay: decayRate(this.by(f.about).axes)
    }, ledgerSize(this.cast.length));
  }

  /** A night at the cove. Two people with nobody else to talk to close the
   *  distance at their own tempo: warmth matched and volume opposed come
   *  back changed, two quiet ones come back wet. */
  private coveNight(): void {
    for (const t of this.threads.active('cove')) {
      if (t.state.mirror) continue;
      const a = this.by(t.subject), c = this.by(t.state.with as VillagerId);
      const pull = Math.round(COVE_PULL * tempo(a.core, c.core));
      this.rel.nudge(a.id, c.id, pull, 2);
      this.rel.nudge(c.id, a.id, pull, 2);
    }
  }

  /** Back from the cove. If they came back closer than a couple's partner
   *  would like, it becomes a secret — and the confession card follows. */
  private coveReturn(t: Thread, day: number): string {
    const a = this.by(t.subject), c = this.by(t.state.with as VillagerId);
    const partner = t.state.partner as VillagerId;
    this.threads.apply([
      { op: 'close', kind: 'cove', subject: a.id },
      { op: 'close', kind: 'cove', subject: c.id }
    ], day);
    const closer = this.rel.worst(a.id, c.id) >= BONDED;
    if (closer && !this.exiled.includes(partner) && this.killed !== partner) {
      this.threads.apply([{ op: 'open', kind: 'secret', subject: a.id,
        state: { with: c.id, partner, asked: false, denied: false, exposed: false } }], day);
      return `${a.name} and ${c.name} are back from the cove. Neither of them is talking about it.`;
    }
    return `${a.name} and ${c.name} are back from the cove, soaked and bored.`;
  }

  /** Arcs whose people are gone, and lies with a clock on them. */
  private tidyArcs(day: number): string[] {
    const out: string[] = [];
    const here = new Set(this.present.map(v => v.id));
    const onIsland = (id: unknown) => typeof id === 'string' && !this.exiled.includes(id) && this.killed !== id;
    for (const t of this.threads.active('ultimatum'))
      if (!onIsland(t.subject) || !onIsland(t.state.target)) this.threads.apply([{ op: 'close', kind: 'ultimatum', subject: t.subject }], day);
    for (const t of this.threads.active('secret')) {
      if (!onIsland(t.subject) || !onIsland(t.state.partner)) {
        this.threads.apply([{ op: 'close', kind: 'secret', subject: t.subject }], day);
        continue;
      }
      // A lie told on a small island does not stay told for long.
      if (t.state.denied && !t.state.exposed && here.has(t.subject) && this.rng() < EXPOSE_CHANCE) {
        this.threads.apply([{ op: 'set', kind: 'secret', subject: t.subject, key: 'exposed', value: true }], day);
        out.push(`Somebody has started a joke about the cove that ${this.by(t.subject).name} is not laughing at.`);
      }
    }
    return out;
  }

  killed: VillagerId | null = null;
  /** Who was holding the knife. */
  killer: VillagerId | null = null;
  /** Who the illness took, if that is how it ended. */
  diedOfIllness: VillagerId | null = null;

  /** The knife, if one turned up: who found it, whether they kept it, and
   *  the day it came out. For the recap; the arc itself lives in threads. */
  knife: { day: number; finder: VillagerId; target: VillagerId; hidden: boolean; cameOut: number | null } | null = null;

  /** Exiles somebody else asked for: exiled villager -> who demanded it. */
  readonly demandedBy = new Map<VillagerId, VillagerId>();

  /** Every evening of the run, for the recap. */
  readonly chronicle = new Chronicle();

  /** Everybody who was ever on this island, gone or not. The recap names
   *  the dead and the exiled, so it needs them. */
  get everyone(): readonly Villager[] { return this.cast; }

  /** What the island thinks of one villager right now. Read-only, for the
   *  stage, which draws it on their face. */
  /** How two people get on: the colder of the two directions. Read-only,
   *  for the stage, which places and turns people by it (D64). */
  between(a: VillagerId, b: VillagerId): number { return this.rel.worst(a, b); }

  standingOf(id: VillagerId): number { return standingOf(this.adults, this.rel, id); }

  /** Who has been sent away. They stay in `cast` so the Burn Book still
   *  resolves their name, but they are gone from everything else. */
  readonly exiled: VillagerId[] = [];
  /** The Void codes of everyone exiled, in order: what the island sends
   *  out into the shared pool when the run is posted. */
  readonly sent: string[] = [];

  /** Children whose parents are not both in camp. Exile, seclusion, going
   *  missing and dying all do this, so there were four ways to orphan a
   *  child before there was any way to respond to one. */
  orphans(): Villager[] {
    const here = new Set(this.inCamp.map(v => v.id));
    return this.cast.filter(v =>
      v.maturesOn !== null
      // Grows up tonight: asking the island to take in someone who will be
      // an adult by the evening report is a card about nothing. Two of the
      // three "silent orphans" in 2000 runs were this case.
      && v.maturesOn > this.state.day
      && !this.taken.has(v.id)
      && (v.parents ?? []).some(p => !here.has(p)));
  }

  /** Children somebody has already answered for. */
  private taken = new Set<VillagerId>();

  /** A child, built from the circumplex rather than from a table.
   *
   *  Their core is midway between their parents with a wobble, and their
   *  own tension carries half the distance between them — so two very
   *  different people make a contradictory child and the player can see
   *  exactly why. It is then snapped to two real traits, because the
   *  coordinates are the model and the traits are what the evening report
   *  can actually say out loud. */
  private beget(aId: VillagerId, bId: VillagerId): void {
    if (this.cast.length >= MAX_POPULATION) return;
    const a = this.by(aId), b = this.by(bId);
    const rng = streamFor(this.seed, `born-${this.state.day}-${aId}${bId}`);
    const target = inherit(a.core, b.core, rng);
    const traits = snapToTraits(target, TRAIT_TABLE, TRAITS.map(t => t.id));
    const id = `v${this.cast.length}`;
    const used = new Set(this.cast.map(v => v.name));
    const name = CANONICAL.find(n => !used.has(n)) ?? `Small ${a.name}`;
    const look = { ...a.look, hair: b.look.hair, shirt: b.look.shirt };
    const kid = makeVillager(id, name, traits, TRAIT_TABLE, look, a.home);
    kid.maturesOn = this.state.day + CHILDHOOD;
    kid.parents = [aId, bId];
    kid.lineage = { islands: 1, exiles: 0, deathsCaused: 0 };

    // Born into existing relationships rather than seeded as a stranger:
    // everybody already knows whose child this is.
    for (const o of this.cast) {
      if (o.id === id) continue;
      const toA = this.rel.get(o.id, aId).affinity;
      const toB = this.rel.get(o.id, bId).affinity;
      const warmth = Math.round((toA + toB) / 2 * 0.6) + 10;
      this.rel.set(o.id, id, { affinity: warmth, respect: 0 });
      this.rel.set(id, o.id, { affinity: 10, respect: 0 });
    }
    this.cast.push(kid);
    this.chronicle.born({ day: this.state.day, child: id, parents: [aId, bId] });
  }

  /** Somebody answers for a child, or nobody does.
   *
   *  Nobody volunteering is not a dead end — it changes who the child
   *  becomes. Their own tension rises and their traits are re-snapped, so
   *  being raised by committee shows up in their personality rather than in
   *  a status flag. */
  private adoptChild(child: VillagerId, by: VillagerId | null): void {
    const kid = this.cast.find(v => v.id === child);
    if (!kid) return;
    this.taken.add(child);
    if (by) {
      kid.parents = [by, by];
      refresh(this.memories,
        { day: this.state.day, holder: child, about: by, kind: 'tookmein',
          weight: 40, decay: decayRate(kid.axes) }, 44);
      return;
    }
    const raised = { ...kid.core, tension: Math.min(1, kid.core.tension + ORPHAN_TENSION) };
    const traits = snapToTraits(raised, TRAIT_TABLE, TRAITS.map(t => t.id));
    const grown = makeVillager(kid.id, kid.name, traits, TRAIT_TABLE, kid.look, kid.home);
    Object.assign(kid, grown, {
      maturesOn: kid.maturesOn, parents: null,
      stress: kid.stress, shame: kid.shame, lineage: kid.lineage
    });
  }

  /** The stranger who is about to walk up the beach. Seed-derived and pure,
   *  so the card that describes them and the arrival that materialises them
   *  are the same person — and two players on the same daily island meet
   *  the same stranger. */
  pending(): Pending {
    const anchor = [...this.present]
      .sort((a, b) => standingOf(this.adults, this.rel, b.id) - standingOf(this.adults, this.rel, a.id))[0]
      ?? this.cast[0]!;
    return pendingNewcomer(this.seed, this.state.day, this.present, anchor,
      this.cast.map(v => v.name));
  }

  /** Materialise them. A warm reception starts their edges a little above
   *  where chemistry alone would put them; a wary one a little below. */
  private arrive(reception: 'warm' | 'wary'): void {
    if (this.cast.length >= 8) return;
    const p = this.pending();
    const id = `v${this.cast.length}`;
    if (this.cast.some(v => v.name === p.slot.name)) return;
    const v = makeVillager(id, p.slot.name, [p.slot.traits[0]!, p.slot.traits[1]!],
      TRAIT_TABLE, p.slot.look, p.slot.home);
    joinIsland(this.cast, this.rel, v, streamFor(this.seed, `arrive-${this.state.day}`));
    const shift = reception === 'warm' ? 8 : -8;
    for (const o of this.cast) {
      if (o.id === id) continue;
      this.rel.nudge(o.id, id, shift, 0);
      this.rel.nudge(id, o.id, shift, 0);
    }
  }

  /** A villager arrives from somebody else's island. */
  adopt(arrival: Villager, carried: CarriedGrievance[], rng: Rng): void {
    joinIsland(this.cast, this.rel, arrival, rng);
    this.carried.set(arrival.id, carried.slice(0, 3));
  }

  /** Grievances about people who are on other islands. They cannot touch a
   *  relationship — there is nobody here to hold them against — but they
   *  can be said out loud, which is the entire point of the feature. */
  readonly carried = new Map<VillagerId, CarriedGrievance[]>();

  /** What the island does not know and the player does. */
  knifeWatch(): DaySummary['knifeWatch'] {
    const t = this.threads.active('knife')[0];
    if (!t) return null;
    const holder = this.cast.find(v => v.id === t.subject);
    const target = this.cast.find(v => v.id === t.state.target);
    if (!holder || !target) return null;
    return {
      holder: holder.name, target: target.name,
      grievance: this.grievanceWeight(holder.id, target.id)
    };
  }

  hostilePairs(): HostilePair[] {
    const out: HostilePair[] = [];
    for (const a of this.cast) for (const b of this.cast) {
      if (a.id >= b.id) continue;
      const affinity = this.rel.worst(a.id, b.id);
      if (affinity > HOSTILE) continue;
      out.push({
        a: a.name, b: b.name, affinity,
        grievance: this.grievanceWeight(a.id, b.id)
      });
    }
    return out.sort((x, y) => y.grievance - x.grievance || x.affinity - y.affinity);
  }

  /** The island's defining conflict, if it has one. */
  get feud(): HostilePair | undefined { return this.hostilePairs()[0]; }

  get burnBook(): readonly Memory[] { return this.memories; }
}
