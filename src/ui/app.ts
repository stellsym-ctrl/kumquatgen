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

import { dailySeed, seedLabel } from '../core/rng.ts';
import { CARDS_PER_DAY } from '../sim/director.ts';
import type { DaySummary } from '../sim/director.ts';
import { Reporter } from '../sim/report.ts';
import { dailyIsland, replayDays, Recorder } from '../sim/replay.ts';
import { adsAvailable, showRewarded, warmAds } from '../net/ads.ts';
import { openBurnBook } from './burnbook.ts';
import { postRun } from '../net/api.ts';
import type { Card } from '../sim/cards.ts';
import { morning } from './morning.ts';
import { cardview, resultview } from './cardview.ts';
import { snapshot, consequences } from './consequence.ts';
import { evening } from './evening.ts';
import { recapFrom } from '../sim/recap.ts';
import { recapScreen } from './recap.ts';
import { Stage } from '../render/stage.ts';
import { el } from './el.ts';
import { planClip, showClip } from './clip.ts';

export function start(root: HTMLElement): void {
  const seed = dailySeed();
  let { d, cast, rel } = dailyIsland(seed);
  // Every decision, so the server can replay the island and trust the score.
  const log = new Recorder();
  const reporter = new Reporter(seed);

  // The island sits above every screen and keeps running between them, so
  // villagers walk from one scene to the next rather than jumping (D53).
  const stageHost = el('div', { class: 'stage' }), into = el('div', { class: 'screen' });
  root.replaceChildren(stageHost, into);
  const stage = new Stage(stageHost, d);

  let card: Card | null = null;
  /** The one redo an island gets (D58). */
  let rewound = false;
  let played = 0;

  /** The morning screen, then the cards, then the night. */
  const toMorning = () => { stage.set({ mode: 'morning' }); morning(into, d, rel, toCards); };

  const toCards = () => {
    played = 0;
    log.morning(d.assignment);
    nextCard();
  };

  const nextCard = () => {
    if (d.dayComplete) return toEvening();
    card = d.nextCard();
    stage.set({ mode: 'card', card });
    cardview(into, card, cast, played, CARDS_PER_DAY, id => {
      const before = snapshot(d, rel);
      const ev = d.choose(card!, id);
      log.chose(id);
      // The choice plays out before anything else happens (D60).
      const cons = consequences(d, rel, before);
      stage.react(cons.reactions);
      resultview(into, card!, ev, cons, played, CARDS_PER_DAY, () => { played++; nextCard(); });
    });
  };

  const toEvening = () => {
    const summary = d.endDay();
    stage.set({ mode: 'evening' });
    const chat = reporter.build({
      summary, cast, memories: d.burnBook, seed,
      away: d.away, carried: d.carried
    });
    const clip = planClip(summary, chat, cast, seedLabel());
    // The redo is for the medicine trek going wrong, and only that: a
    // retry, never a way to buy back the drama (CLAUDE.md #5).
    const trekWentWrong = summary.events.some(e => e.kind === 'sickness' && e.threadKey !== 'sickness.send.ok');
    const ads = adsAvailable();
    if (ads) void warmAds();
    const dd = d;
    evening(into, summary, chat, cast,
      () => summary.final ? over(summary) : toMorning(), {
        ...(clip ? { onClip: () => showClip(dd, clip) } : {}),
        ...(ads ? { onPeek: () => void showRewarded('burnbook').then(ok => ok && openBurnBook(dd.burnBook, dd.everyone, summary.day)) } : {}),
        ...(ads && trekWentWrong && !rewound ? { onRewind: () => void showRewarded('rewind').then(ok => ok && redo()) } : {})
      });
  };

  /** Back to this morning: the island rebuilt from the log without today,
   *  which the deterministic simulation makes exact. The log loses the day
   *  too, so the server replays the version that was actually played. */
  const redo = () => {
    rewound = true;
    log.log.days.pop();
    ({ d, cast, rel } = replayDays(seed, log.log.days));
    stage.setDirector(d);
    toMorning();
  };

  /** The run is over, by lasting or by falling apart: the recap. */
  const over = (s: DaySummary) => {
    stage.set({ mode: 'recap' });
    // Posted once, when it is over. Offline, or with no server configured,
    // this resolves to null and the recap simply has no percentile.
    const standing = postRun(seedLabel(), log.log);
    recapScreen(into, recapFrom(d, s), seedLabel(), () => location.reload(), standing);
  };

  // Dev only: ?autoplay plays the whole island with the stand-in skilled
  // player and lands on the recap, so the recap can be looked at without
  // sixty taps. Loaded on demand, so the player never ships in the bundle
  // a real visitor downloads.
  if (new URLSearchParams(location.search).has('autoplay')) {
    void import('../../tools/player.ts').then(({ skilled }) => {
      let last: DaySummary;
      do {
        d.autoAssign('smart');
        while (!d.dayComplete) { const c = d.nextCard(); d.choose(c, skilled(c, d.state.rations, d.state.day).id); }
        last = d.endDay();
      } while (!last.final);
      over(last);
    });
    return;
  }

  toMorning();
}
