/* ------------------------------------------------------------------ *
 * The evening: the group chat, and the receipt.
 *
 * The report module already turns a DaySummary into a transcript, so
 * this screen is mostly typography. The one piece of judgement here is
 * the order: the chat first, the numbers after. The island's opinion of
 * what happened is the content; the harvest is the footnote that proves
 * it mattered.
 * ------------------------------------------------------------------ */

import type { DaySummary } from '../sim/director.ts';
import type { Villager } from '../sim/villager.ts';
import type { Message } from '../sim/report.ts';
import { el, mount, n1, signed } from './el.ts';

/** A hue per speaker. Six villagers in one orange were unreadable as a group
 *  chat — the eye needs to follow who is talking without reading every name.
 *
 *  Stepped by the golden angle rather than hashed from the name: hashing gave
 *  no guarantee of separation and promptly put Otto and Faye on the same
 *  green. 137.5 degrees keeps every pair of the eight maximally far apart,
 *  and indexing the roster means a villager keeps their colour all game. */
const GOLDEN_ANGLE = 137.5;
export const hueFor = (cast: Villager[], name: string): number => {
  const i = cast.findIndex(v => v.name === name);
  return ((i < 0 ? cast.length : i) * GOLDEN_ANGLE + 28) % 360;
};

/** What else the evening offers. The two ad offers (D58) are absent
 *  unless an ad can actually be shown. */
export interface Extras { onClip?: () => void; onPeek?: () => void; onRewind?: () => void; standingNews?: { rose: boolean; text: string }[] }

export function evening(
  into: HTMLElement, s: DaySummary, chat: Message[], cast: Villager[],
  onNext: () => void, extra: Extras = {}
): void {
  const { onClip, onPeek, onRewind, standingNews = [] } = extra;
  const p = s.production;

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, `Night ${s.day}`),
      el('span', { class: 'rations' }, `${s.rations} kumquats`)
    ),

    el('div', { class: 'chat' },
      chat.map(m => m.kind === 'say'
        ? el('div', { class: 'say', style: `--speaker:${hueFor(cast, m.from ?? '')}` },
            el('span', { class: 'from' }, m.from ?? ''),
            el('span', { class: 'text' }, m.text))
        : el('div', { class: `line ${m.kind}` }, m.text))
    ),

    el('div', { class: `ledger ${p.net < 0 ? 'short' : 'over'}` },
      el('div', { class: 'big' }, `${signed(p.net)} today`),
      el('div', { class: 'small' }, `harvest ${n1(p.produced)} · eaten ${n1(p.consumed)}`)
    ),

    p.halted.length ? el('div', { class: 'warn feud' },
      p.halted.map(([sector, a, b]) => `${a} and ${b} wasted ${sector}.`).join(' ')) : null,

    s.knifeWatch ? el('div', { class: 'warn dread' },
      `${s.knifeWatch.holder} still has the knife, and still cannot look at ${s.knifeWatch.target}.`) : null,

    standingNews.map(n => el('div', { class: `warn ${n.rose ? 'bonded' : 'feud'}` }, n.text)),

    s.matured.length ? el('div', { class: 'warn bonded' },
      s.matured.length > 1 ? `${s.matured.join(' and ')} are grown now. They are four days old.`
        : `${s.matured[0]} is grown now, at four days old, and will be working tomorrow.`) : null,

    onPeek || onRewind ? el('div', { class: 'extras' },
      onPeek ? el('button', { class: 'peek', click: onPeek }, 'Read the Burn Book') : null,
      onRewind ? el('button', { class: 'rewind', click: onRewind }, 'Redo today') : null) : null,

    el('div', { class: 'actions' },
      el('button', { class: 'go', click: onNext },
        s.final ? 'See how it ended' : 'Next morning'),
      onClip ? el('button', { class: 'ghost', click: onClip }, 'Clip it') : null
    )
  );
}
