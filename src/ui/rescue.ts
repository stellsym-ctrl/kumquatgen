/* Day 20 (D70): the boat, on screen, before the recap. */
import type { Rescue } from '../sim/rescue.ts';
import { el, mount } from './el.ts';

export function rescueScreen(into: HTMLElement, r: Rescue, onNext: () => void): void {
  mount(into,
    el('div', { class: 'bar' }, el('span', { class: 'day' }, 'Day 20'), el('span', { class: 'rations' }, 'the boat')),
    el('div', { class: 'rescue-card' },
      el('div', { class: 'kicker' }, 'The twentieth morning'),
      el('div', { class: 'epi-title' }, r.title),
      r.lines.map(l => el('p', {}, l))),
    el('div', { class: 'actions' }, el('button', { class: 'go', click: onNext }, 'How it ended')));
}
