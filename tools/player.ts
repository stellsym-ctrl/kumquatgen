/** Stand-in players for the harnesses and the tests.
 *
 *  One definition, imported everywhere. This used to be copy-pasted into
 *  five harnesses and six test files, and it drifted: the sectors test ran a
 *  player who never answered a crisis, so every island died of neglect
 *  whatever the assignment and the test measured nothing while passing.
 *
 *  Card options went from a fixed pair to two-or-three, which is also why
 *  these have to stop indexing `options[1]` by hand.
 */
import type { Card, Option } from '../src/sim/cards.ts';
import type { Rng } from '../src/core/rng.ts';

export type Policy = 'skilled' | 'careless' | 'kind' | 'harsh';

const byRations = (card: Card): Option =>
  card.options.reduce((best, o) => (o.rations > best.rations ? o : best), card.options[0]!);

/** A plausible good player: answer every crisis, mediate a real feud, take a
 *  gamble when the odds read well, otherwise protect the stockpile. */
export function skilled(card: Card, rations = 90, day = 1): Option {
  if (card.kind === 'sickness' || card.kind === 'mediation')
    return card.options[0]!;
  // A search party is an allocation, so the answer depends on the
  // stockpile. Hardcoding the first option here made the card look like a
  // dominated choice when the dominance was in the stand-in player.
  if (card.kind === 'missing') {
    const [willing, everyone, wait] = card.options as [Option, Option, Option];
    if (rations < 25) return wait;
    return rations > 70 ? everyone : willing;
  }
  // Letting somebody walk out is free and talking them round costs three
  // rations, so a pure rations-maximiser let EVERY leaver go — the
  // dominated-choice artifact again, in the player rather than the card.
  // A real player weighs whether the island can spare them.
  if (card.kind === 'seclusion') {
    const [go, stay] = card.options as [Option, Option];
    // Decided on WHO is leaving, which the card states. Somebody the island
    // has written off is costing food through the disgrace penalty, so let
    // them go; somebody leaving out of pride is the best worker here, so
    // fight for them. A rations-maximiser let every leaver go (going is
    // free, talking costs three) and a stockpile check let almost none.
    return card.slots?.WHY === 'above it' ? stay : go;
  }
  // Not a rations decision at all — a values one. Telling gave +2 and a
  // rations-maximiser therefore told every time, so a well-played island
  // never saw the rest of the arc. A good player hands it over; the
  // reckoning is a consequence of bad play, and `careless` measures it.
  if (card.kind === 'knife') return card.options[0]!;
  // Also not a rations decision, though it looks like one: a child costs six
  // now and works later, so a pure maximiser declined 100% of the time and
  // the arc never fired. The real read is runway — can the island carry a
  // mouth, and is there time for them to grow up and pay it back.
  if (card.kind === 'procreate') {
    const [yes, no] = card.options as [Option, Option];
    return rations > 65 && day <= 14 ? yes : no;
  }
  // The D51 arcs are values decisions too, and each needs an explicit read
  // or the stand-in falls back to rations and every one is a coin toss.
  // Favour: try to make peace when the odds are decent, otherwise keep
  // the friend — a debt is cheaper to lose than a friendship.
  if (card.kind === 'favour') {
    const talk = card.options.find(o => o.id === 'talk')!;
    return Number((card.slots?.ODDS ?? '0%').replace('%', '')) >= 55 ? talk : card.options.find(o => o.id === 'refuse')!;
  }
  // Ultimatum: buy the three days and spend them mediating. When they are
  // up, keep the island whole if it can be kept whole.
  if (card.kind === 'ultimatum')
    return card.options.find(o => o.id === 'stall') ?? card.options.find(o => o.id === 'bluff') ?? card.options[0]!;
  // Return the favour while the stores can carry the slower worker (D62).
  if (card.kind === 'payback') return card.options.find(o => o.id === (rations >= 45 ? 'repay' : 'dodge'))!;
  // The arcs from D65. A good player gives the worn-out helper the day when
  // the stores can stand it; asks about a basket quietly; brings the
  // accuser to dinner while there is food for it; and gives credit where
  // it is due. The promise is made in public: stakes, not peace.
  if (card.kind === 'yes') return card.options.find(o => o.id === (rations >= 50 ? 'rest' : 'share'))!;
  if (card.kind === 'promise') return card.options.find(o => o.id === 'public')!;
  if (card.kind === 'basket') return card.options.find(o => o.id === 'private')!;
  if (card.kind === 'dinner') return card.options.find(o => o.id === (rations >= 50 ? 'invite' : 'return'))!;
  if (card.kind === 'credit') return card.options.find(o => o.id === 'expose')!;
  if (card.kind === 'campaign') return card.options.find(o => o.id === 'hearing')!;
  if (card.kind === 'blanket') return card.options.find(o => o.id === 'ask')!;
  // Tell the truth. The lie is a bet a good player does not take.
  if (card.kind === 'confession') return card.options.find(o => o.id === 'tell')!;
  // Get between them, always. Watching is what a careless island does.
  if (card.kind === 'reckoning') return card.options[0]!;
  if (card.kind === 'spectacle')
    return Number((card.slots?.ODDS ?? '0%').replace('%', '')) >= 55
      ? card.options[0]! : card.options[1]!;
  return byRations(card);
}

export const careless = (card: Card, rng: Rng): Option =>
  card.options[Math.floor(rng() * card.options.length)]!;

/** Always the gentlest option, and always the first — which is not the same
 *  thing, but it is what "kind" meant before options could number three. */
export const kind = (card: Card): Option => card.options[0]!;
export const harsh = (card: Card): Option => card.options[card.options.length - 1]!;

export function choose(policy: Policy, card: Card, rng: Rng, rations?: number, day?: number): Option {
  if (policy === 'skilled') return skilled(card, rations, day);
  if (policy === 'careless') return careless(card, rng);
  if (policy === 'kind') return kind(card);
  return harsh(card);
}
