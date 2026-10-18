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
import type { Epilogue } from '../sim/epilogue.ts';
import type { Rescue } from '../sim/rescue.ts';
import type { Villager } from '../sim/villager.ts';
import { hueFor } from './evening.ts';

export function recapScreen(
  into: HTMLElement, r: Recap, islandLabel: string, onAgain: () => void,
  standing: Promise<Standing | null> = Promise.resolve(null),
  epi: Epilogue | null = null, cast: Villager[] = [], rescue: Rescue | null = null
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
    // Day 20, real or the one they missed (D70).
    rescue ? el('div', { class: `rescue-card${rescue.hypothetical ? ' missed' : ''}` },
      el('div', { class: 'kicker' }, rescue.hypothetical ? 'What day 20 would have looked like' : 'Day 20'),
      el('div', { class: 'epi-title' }, rescue.title),
      rescue.lines.map(l => el('p', {}, l))) : null,
    // The story of the island, before the awards that score it (D67).
    epi ? el('div', { class: 'epilogue' },
      el('div', { class: 'kicker' }, 'Island epilogue'),
      el('div', { class: 'epi-title' }, epi.title),
      epi.lines.map(l => el('p', {}, l)),
      el('div', { class: 'epi-stats' }, epi.stats.map(s => el('div', {}, el('b', {}, s.value), el('span', {}, s.label)))),
      epi.chat.length ? el('div', { class: 'chat epi-chat' },
        el('div', { class: 'line system' }, 'The last thing anybody said'),
        epi.chat.map(m => el('div', { class: 'say', style: `--speaker:${hueFor(cast, m.from)}` },
          el('span', { class: 'from' }, m.from), el('span', { class: 'text' }, m.text)))) : null) : null,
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
