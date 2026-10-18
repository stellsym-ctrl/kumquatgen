/* ------------------------------------------------------------------ *
 * A card: the choice half of the day.
 *
 * Deliberately shows no numbers on the options. Every option carries a
 * `rations` estimate, and putting it on the button would turn a question
 * about who the player is willing to let down into arithmetic — the
 * stand-in players in tools/ already demonstrated how fast a visible
 * cost collapses a card into one dominant answer. The consequence
 * arrives in the evening, in somebody's own words.
 * ------------------------------------------------------------------ */

import type { Card } from '../sim/cards.ts';
import type { Villager, VillagerId } from '../sim/villager.ts';
import type { DayEvent } from '../sim/director.ts';
import type { Consequences } from './consequence.ts';
import { el, mount } from './el.ts';

export function cardview(
  into: HTMLElement, card: Card, cast: Villager[],
  index: number, total: number, onChoose: (optionId: string) => void,
  mon: HTMLElement | null = null
): void {
  const name = (id: VillagerId) => cast.find(v => v.id === id)?.name ?? '?';

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, card.kicker),
      el('span', { class: 'rations' }, `${index + 1} of ${total}`)
    ),
    mon,
    el('div', { class: 'card' },
      el('h2', {}, card.title),
      el('p', { class: 'prompt' }, card.prompt),
      card.cast.length && !mon
        ? el('div', { class: 'present' }, card.cast.map(id => name(id)).join(' · '))
        : null
    ),
    el('div', { class: 'options' },
      card.options.map(o =>
        el('button', { class: 'option', click: () => onChoose(o.id) }, o.label))
    )
  );
}

/** The other half of a card (D60): what the choice did, before anything
 *  else happens. The outcome sentence the engine always wrote and nobody
 *  saw until the evening, and what moved between whom. The stage is
 *  acting it out above while this is on screen. */
export function resultview(
  into: HTMLElement, card: Card, ev: DayEvent, cons: Consequences,
  index: number, total: number, onNext: () => void,
  mon: HTMLElement | null = null
): void {
  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, card.kicker),
      el('span', { class: 'rations' }, `${index + 1} of ${total}`)
    ),
    mon,
    el('div', { class: 'card result' },
      el('div', { class: 'chose' }, ev.choice),
      el('p', { class: 'outcome' }, ev.outcome.charAt(0).toUpperCase() + ev.outcome.slice(1)),
      el('ul', { class: 'fallout' },
        cons.lines.map(l => el('li', { class: l.tone }, l.text)))
    ),
    el('div', { class: 'actions' },
      el('button', { class: 'go', click: onNext }, index + 1 >= total ? 'To the evening' : 'Next'))
  );
}
