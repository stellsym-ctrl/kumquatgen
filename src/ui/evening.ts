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
import type { Message } from '../sim/report.ts';
import { el, mount, n1, signed } from './el.ts';

export function evening(
  into: HTMLElement, s: DaySummary, chat: Message[], onNext: () => void
): void {
  const p = s.production;

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, `Night ${s.day + 1}`),
      el('span', { class: 'rations' }, `${s.rations} kumquats`)
    ),

    el('div', { class: 'chat' },
      chat.map(m => m.kind === 'say'
        ? el('div', { class: 'say' },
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

    s.matured.length ? el('div', { class: 'warn bonded' },
      `${s.matured.join(' and ')} ${s.matured.length > 1 ? 'are' : 'is'} grown now.`) : null,

    el('div', { class: 'actions' },
      el('button', { class: 'go', click: onNext },
        s.gameOver ? 'See how it ended' : 'Next morning')
    )
  );
}
