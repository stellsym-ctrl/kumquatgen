/* ------------------------------------------------------------------ *
 * The shell: morning -> three cards -> evening -> morning.
 *
 * The whole game loop is the `next()` function at the bottom, and it is
 * deliberately the only place that decides what screen comes next. The
 * screens themselves take a callback and know nothing about each other.
 *
 * Nothing here touches the simulation except through the Director's
 * public surface, which is the point: if a rule can only be expressed
 * by reaching into the sim from the UI, the rule is in the wrong place.
 * ------------------------------------------------------------------ */

import { makeRng, dailySeed, seedLabel } from '../core/rng.ts';
import { Director, CARDS_PER_DAY } from '../sim/director.ts';
import type { DaySummary } from '../sim/director.ts';
import { Reporter } from '../sim/report.ts';
import { defaultSlots, buildCast, initialRelations } from '../sim/setup.ts';
import type { Card } from '../sim/cards.ts';
import { morning } from './morning.ts';
import { cardview } from './cardview.ts';
import { evening } from './evening.ts';
import { el, mount } from './el.ts';

export function start(into: HTMLElement): void {
  const seed = dailySeed();
  const rng = makeRng(seed);
  const cast = buildCast(defaultSlots('daily'), 'daily');
  const rel = initialRelations(cast, rng);
  const d = new Director(cast, rel, rng, seed);
  const reporter = new Reporter(seed);

  let card: Card | null = null;
  let played = 0;

  /** The morning screen, then the cards, then the night. */
  const toMorning = () => morning(into, d, rel, toCards);

  const toCards = () => {
    played = 0;
    nextCard();
  };

  const nextCard = () => {
    if (d.dayComplete) return toEvening();
    card = d.nextCard();
    cardview(into, card, cast, played, CARDS_PER_DAY, id => {
      d.choose(card!, id);
      played++;
      nextCard();
    });
  };

  const toEvening = () => {
    const summary = d.endDay();
    const chat = reporter.build({
      summary, cast, memories: d.burnBook, seed,
      away: d.away, carried: d.carried
    });
    evening(into, summary, chat, cast,
      () => summary.gameOver ? over(summary) : toMorning());
  };

  const over = (s: DaySummary) => {
    const why = s.gameOver === 'starvation'
      ? 'The stores ran out.'
      : s.gameOver === 'killed'
        ? 'It was never really about the food.'
        : 'Somebody did not make it.';
    mount(into,
      el('div', { class: 'bar' },
        el('span', { class: 'day' }, `Day ${s.day}`),
        el('span', { class: 'rations' }, seedLabel())
      ),
      el('div', { class: 'card' },
        el('h2', {}, why),
        el('p', { class: 'prompt' },
          `${s.day} ${s.day === 1 ? 'day' : 'days'} on the island. `
          + (s.hostilePairs[0]
            ? `${s.hostilePairs[0].a} and ${s.hostilePairs[0].b} never did make it up.`
            : 'Nobody left holding a grudge, at least.'))
      ),
      el('div', { class: 'actions' },
        el('button', { class: 'go', click: () => location.reload() }, 'Again'))
    );
  };

  toMorning();
}
