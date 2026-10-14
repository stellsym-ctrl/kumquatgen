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
import { el, mount } from './el.ts';

export function cardview(
  into: HTMLElement, card: Card, cast: Villager[],
  index: number, total: number, onChoose: (optionId: string) => void
): void {
  const name = (id: VillagerId) => cast.find(v => v.id === id)?.name ?? '?';

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, card.kicker),
      el('span', { class: 'rations' }, `${index + 1} of ${total}`)
    ),
    el('div', { class: 'card' },
      el('h2', {}, card.title),
      el('p', { class: 'prompt' }, card.prompt),
      card.cast.length
        ? el('div', { class: 'present' }, card.cast.map(id => name(id)).join(' · '))
        : null
    ),
    el('div', { class: 'options' },
      card.options.map(o =>
        el('button', { class: 'option', click: () => onChoose(o.id) }, o.label))
    )
  );
}
