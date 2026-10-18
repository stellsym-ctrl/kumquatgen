/* ------------------------------------------------------------------ *
 * The title and how-to-play (D63).
 *
 * The review: "there's no loading screen, no menu". The island is
 * already drawing behind this at dawn, so the title is a card over it
 * rather than a separate scene: the first thing a TikTok arrival sees is
 * the place and the people, then one button.
 *
 * How to play opens by itself the first time (remembered per browser,
 * and only as a convenience: without storage it simply opens again).
 * ------------------------------------------------------------------ */

import { el, mount } from './el.ts';

const SEEN = 'kq.howto.seen';
const seen = (): boolean => { try { return localStorage.getItem(SEEN) === '1'; } catch { return false; } };
const markSeen = (): void => { try { localStorage.setItem(SEEN, '1'); } catch { /* private window */ } };

const STEPS: [string, string][] = [
  ['Six people, one island, twenty days', 'You are not on the island. You decide who works where each morning, and how each day’s three situations end.'],
  ['Mornings cost food or friendships', 'Each villager is a chip showing what they will harvest. Put two people who can’t stand each other in the same place and they waste it. Tap a villager, then a place.'],
  ['Every choice changes someone', 'After you choose, watch the island: hearts, storm clouds and who turns away. The panel says who will remember it.'],
  ['Feuds starve you. So does giving in', 'Kindness costs food and grudges cost harvests. When someone falls sick, only the people who like or respect them will walk for the medicine.'],
  ['The score is friendship', 'Every night adds a point for each pair of real friends. Last twenty days and keep the most friends to rank high among everyone playing today’s island.']
];

export function howToPlay(onClose: () => void = () => {}): void {
  markSeen();
  const close = () => { overlay.remove(); onClose(); };
  const overlay = el('div', { class: 'howto', click: (e: Event) => { if (e.target === overlay) close(); } },
    el('div', { class: 'howto-sheet' },
      el('div', { class: 'howto-title' }, 'How to play'),
      el('ol', { class: 'howto-steps' },
        STEPS.map(([h, b]) => el('li', {}, el('div', { class: 'howto-h' }, h), el('div', { class: 'howto-b' }, b)))),
      el('div', { class: 'actions' }, el('button', { class: 'go', click: close }, 'Got it'))));
  document.body.appendChild(overlay);
}

export function titleScreen(into: HTMLElement, island: string, onPlay: () => void): void {
  mount(into,
    el('div', { class: 'title' },
      el('div', { class: 'title-kicker' }, `Today’s island · ${island}`),
      el('h1', { class: 'title-name' }, 'The Kumquat Generation'),
      el('p', { class: 'title-tag' }, 'Six people. One island. Twenty days. Keep them alive, and keep them friends.'),
      el('div', { class: 'title-actions' },
        el('button', { class: 'go big', click: onPlay }, 'Play today’s island'),
        el('button', { class: 'ghost', click: () => howToPlay() }, 'How to play')),
      el('p', { class: 'title-note' }, 'Everyone gets the same island today. Tomorrow there is a new one.')));
  if (!seen()) howToPlay();
}
