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
import { monitor, changedPairs, BADGE } from './monitor.ts';
import { bandOf } from '../sim/standing.ts';
import { evening } from './evening.ts';
import { recapFrom } from '../sim/recap.ts';
import { recapScreen } from './recap.ts';
import { LiveStage } from '../render3d/choose.ts';
import { el } from './el.ts';
import { planClip, showClip } from './clip.ts';
import { titleScreen } from './title.ts';
import { epilogueFrom } from '../sim/epilogue.ts';
import { rescueFrom } from '../sim/rescue.ts';
import { rescueScreen } from './rescue.ts';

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
  const stage = new LiveStage(stageHost, d);

  let card: Card | null = null;
  /** Everyone's standing band when the day's cards began, so the evening
   *  can say whose moved (D61). */
  let bandsAtDawn = new Map<string, ReturnType<typeof bandOf>>();
  /** The one redo an island gets (D58). */
  let rewound = false;
  let played = 0;

  /** The morning screen, then the cards, then the night. */
  const toMorning = () => { stage.set({ mode: 'morning' }); morning(into, d, rel, toCards); };

  const toCards = () => {
    played = 0;
    log.morning(d.assignment);
    bandsAtDawn = new Map(d.everyone.filter(v => !d.children.includes(v.id)).map(v => [v.id, bandOf(d.standingOf(v.id))]));
    nextCard();
  };

  const nextCard = () => {
    if (d.dayComplete) return toEvening();
    card = d.nextCard();
    stage.set({ mode: 'card', card });
    const present = card.cast;
    cardview(into, card, cast, played, CARDS_PER_DAY, id => {
      const before = snapshot(d, rel);
      const ev = d.choose(card!, id);
      log.chose(id);
      // The choice plays out before anything else happens (D60).
      const cons = consequences(d, rel, before);
      stage.react(cons.reactions);
      resultview(into, card!, ev, cons, played, CARDS_PER_DAY, () => { played++; nextCard(); },
        monitor(d, rel, present, changedPairs(before.aff, rel, present)));
    }, monitor(d, rel, present));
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
    const standingNews = [...bandsAtDawn].flatMap(([id, b0]) => {
      const v = d.everyone.find(x => x.id === id); if (!v || summary.final && d.away.includes(id)) return [];
      const b1 = bandOf(d.standingOf(id)); if (b1 === b0) return [];
      const ORDER = ['disgraced', 'diminished', 'held', 'well liked', 'cherished'];
      const rose = ORDER.indexOf(b1) > ORDER.indexOf(b0);
      return [{ rose, text: b1 === 'held' ? `${v.name} is back to ordinary standing.` : `${v.name} is ${BADGE[b1].word} on the island now.` }];
    });
    evening(into, summary, chat, cast,
      () => summary.final ? over(summary) : toMorning(), {
        standingNews,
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
    // Day 20 (D70). An island that made it watches the boat come before
    // the recap; one that did not is told what the boat would have found.
    const r = rescueFrom(d, s);
    if (!r.hypothetical) {
      stage.set({ mode: 'rescue', leaving: r.leaving, staying: r.staying });
      rescueScreen(into, r, () => recap(s, r));
      return;
    }
    recap(s, r);
  };
  const recap = (s: DaySummary, r: ReturnType<typeof rescueFrom>) => {
    stage.set({ mode: 'recap' });
    // Posted once, when it is over. Offline, or with no server configured,
    // this resolves to null and the recap simply has no percentile.
    const standing = postRun(seedLabel(), log.log);
    recapScreen(into, recapFrom(d, s), seedLabel(), () => location.reload(), standing, epilogueFrom(d, s), [...d.everyone], r);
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

  // The title over the island at dawn (D63).
  stage.set({ mode: 'morning' });
  titleScreen(into, seedLabel(), toMorning);
}
