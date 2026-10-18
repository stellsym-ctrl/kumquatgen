/* ------------------------------------------------------------------ *
 * The recap screen: how the island ended.
 *
 * Headline first — camaraderie, in words and as a number — then the
 * plain facts, then the awards. Sharing is one button: the phone's share
 * sheet where there is one, a download where there is not.
 * ------------------------------------------------------------------ */

import type { Recap } from '../sim/recap.ts';
import { el, mount } from './el.ts';
import { shareCardBlob } from './sharecard.ts';
import type { Standing } from '../net/api.ts';

export function recapScreen(
  into: HTMLElement, r: Recap, islandLabel: string, onAgain: () => void,
  standing: Promise<Standing | null> = Promise.resolve(null)
): void {
  // Where this island sits among today's, when the server answers. Until
  // then, and if it never does, the line is simply absent.
  const rank = el('div', { class: 'rank' });
  let rankText = '';
  void standing.then(s => {
    if (!s || s.players < 2) return;
    const p = Math.round(s.percentile), n = `today's ${s.players.toLocaleString()} islands`;
    rankText = p >= 50 ? `Top ${Math.max(1, 100 - p)}% of ${n}.` : p > 0 ? `Better than ${p}% of ${n}.` : `The roughest of ${n}.`;
    rank.textContent = rankText;
  });
  const share = async (btn: HTMLButtonElement) => {
    btn.disabled = true;
    try {
      const blob = await shareCardBlob(r, islandLabel);
      const file = new File([blob], `kumquat-${islandLabel}.png`, { type: 'image/png' });
      const text = `Camaraderie ${r.score} · ${r.label}.${rankText ? ' ' + rankText : ''} The Kumquat Generation, island ${islandLabel}.`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
      } else {
        const a = el('a', { href: URL.createObjectURL(blob), download: file.name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch { /* the user closed the share sheet */ }
    btn.disabled = false;
  };

  const shareBtn = el('button', { class: 'go' }, 'Share the island');
  shareBtn.addEventListener('click', () => share(shareBtn));

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, 'The recap'),
      el('span', { class: 'rations' }, `island ${islandLabel}`)
    ),
    el('div', { class: 'recap-head' },
      el('div', { class: 'kicker' }, 'Camaraderie'),
      el('div', { class: 'score' }, String(r.score)),
      el('div', { class: 'label' }, r.label),
      rank,
      el('div', { class: 'peace' }, r.peace),
      el('div', { class: 'facts' }, r.facts),
      el('div', { class: 'ending' }, r.ending)
    ),
    el('div', { class: 'awards' },
      r.awards.map(a => el('div', { class: `award ${a.id}` },
        el('div', { class: 'atitle' }, a.title),
        el('div', { class: 'aline' }, a.line),
        a.detail ? el('div', { class: 'adetail' }, a.detail) : null))
    ),
    el('div', { class: 'actions' },
      shareBtn,
      el('button', { class: 'ghost', click: onAgain }, 'Again'))
  );
}
