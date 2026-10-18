/* ------------------------------------------------------------------ *
 * The morning: where everybody works.
 *
 * This is the constraint half of the day, and the decision it exists to
 * pose is a trade, not a puzzle: the two villagers who work hardest are
 * often the two who cannot stand each other. Putting them on the best
 * ground together harvests almost nothing. Splitting them wastes the
 * ground. Neither is wrong.
 *
 * For that trade to be a decision rather than a guess, the screen has to
 * show the cost BEFORE the player commits. So selecting a villager runs
 * the real `produce` once per sector and labels each one with what the
 * island's net would become. The UI never re-derives a yield formula of
 * its own — a second copy of the economy here would drift from the one
 * being balanced, and the player would be optimising against a number
 * the simulation does not use.
 * ------------------------------------------------------------------ */

import { BADGE } from './monitor.ts';
import { bandOf } from '../sim/standing.ts';
import { bondLabel } from '../sim/words.ts';
import type { Director } from '../sim/director.ts';
import type { Relations } from '../sim/relations.ts';
import type { VillagerId } from '../sim/villager.ts';
import { HOSTILE, BONDED } from '../sim/relations.ts';
import { openSectors, assignmentWarnings, crowding,
         type SectorId, type Assignment } from '../sim/sectors.ts';
import { el, mount, n1, signed } from './el.ts';

/** Which villager the player has picked up, if any. Survives re-renders
 *  within the screen and is dropped when the screen is left. */
let held: VillagerId | null = null;

export function morning(
  into: HTMLElement, d: Director, rel: Relations, onStart: () => void
): void {
  held = null;
  const redraw = () => draw(into, d, rel, redraw, onStart);
  redraw();
}

/** Net rations if the day ended on `trial`. Restores the real assignment. */
function probe(d: Director, trial: Assignment): number {
  const keep = d.assignment;
  d.assignment = trial;
  const net = d.preview().net;
  d.assignment = keep;
  return net;
}

function draw(
  into: HTMLElement, d: Director, rel: Relations,
  redraw: () => void, onStart: () => void
): void {
  const cast = d.present;
  const open = openSectors(cast.length);
  const live = d.preview();
  // Only the people actually working are on any ground together, so they are
  // the only ones who can crowd a sector or fall out in one. Warning about a
  // feud between somebody at the dock and somebody sick in his hammock
  // describes a fight that is not happening, and the economy agrees: it
  // applies no penalty for it.
  const working = d.atWork;
  const warnings = assignmentWarnings(working, rel, d.assignment);
  const byId = (id: VillagerId) => cast.find(v => v.id === id);

  /** Projected output for one villager, and why it is that number. */
  const outputOf = (id: VillagerId) => live.yields.find(y => y.villager === id);

  const place = (id: VillagerId, s: SectorId) => {
    d.assign(id, s);
    held = null;
    redraw();
  };
  const pick = (id: VillagerId) => {
    held = held === id ? null : id;
    redraw();
  };

  const baseline = live.net;

  /* ------------------------------- chips ------------------------------- */

  const chip = (id: VillagerId) => {
    const v = byId(id)!;
    const y = outputOf(id);
    // What the island thinks of them, on their chip all morning (D61).
    const badge = BADGE[bandOf(d.standingOf(id))].mark;
    const bad = y?.reason === 'feud' || y?.reason === 'understaffed';
    // When somebody is held, every OTHER chip is dimmed: the question on
    // screen is where this one person goes.
    return el('button', {
      class: `chip${held === id ? ' held' : ''}${held && held !== id ? ' muted' : ''}`
             + (bad ? ' bad' : ''),
      click: () => pick(id)
    },
      el('span', { class: 'who' }, v.name),
      badge ? el('span', { class: `mon-badge ${badge.includes('★') ? 'up' : 'down'}` }, badge) : null,
      el('span', { class: 'num' }, y ? n1(y.amount) : '0.0')
    );
  };

  /* ------------------------------ sectors ------------------------------ */

  const sectorCard = (s: typeof open[number]) => {
    const here = working.filter(v => d.assignment[v.id] === s.id);
    const mine = warnings.filter(w => w.sector === s.id);

    // What happens if the held villager goes here. Computed by running the
    // real economy on a hypothetical assignment, not by guessing.
    let verdict: HTMLElement | null = null;
    if (held && d.assignment[held] !== s.id) {
      const delta = probe(d, { ...d.assignment, [held]: s.id }) - baseline;
      const worst = here.reduce<{ name: string; score: number } | null>((acc, o) => {
        const score = rel.worst(held!, o.id);
        return !acc || score < acc.score ? { name: o.name, score } : acc;
      }, null);
      const trouble = worst && worst.score <= HOSTILE
        ? `${worst.name}: ${bondLabel(worst.score).toLowerCase()}`
        : worst && worst.score >= BONDED ? `with ${worst.name}` : null;
      // The crowding this placement WOULD cause belongs here, beside the
      // number it explains — not in the sector's meta line, where a
      // hypothetical reads as a statement about how things already are.
      const wouldCrowd = here.length + 1 > s.capacity;
      verdict = el('div', {
        class: `verdict ${delta >= 0.05 ? 'up' : delta <= -0.05 ? 'down' : 'flat'}`
      }, `${signed(delta)} a day`,
         trouble ? ` · ${trouble}` : '',
         wouldCrowd ? ' · would crowd' : '');
    }

    // Current state only. What a placement would do is the verdict's job.
    const crowd = crowding(s, here.length);

    return el('div', {
      class: `sector${held && d.assignment[held] !== s.id ? ' target' : ''}`,
      click: () => { if (held && d.assignment[held] !== s.id) place(held, s.id); }
    },
      el('div', { class: 'srow' },
        el('span', { class: 'sname' }, s.name),
        el('span', { class: 'smeta' },
          `×${s.yield.toFixed(2)}`,
          s.needs > 1 ? ` · needs ${s.needs}` : '',
          crowd < 1 ? ` · crowded` : ''
        )
      ),
      el('div', { class: 'crew' },
        here.length ? here.map(v => chip(v.id)) : el('span', { class: 'empty' }, 'nobody')
      ),
      verdict,
      mine.map(w => el('div', { class: `warn ${w.kind}` }, w.message))
    );
  };

  /* ------------------------------ the page ----------------------------- */

  const loose = working.filter(v => !open.some(s => s.id === d.assignment[v.id]));
  const eat = live.consumed;
  const net = live.net;

  mount(into,
    el('div', { class: 'bar' },
      el('span', { class: 'day' }, `Day ${d.state.day}`),
      el('span', { class: 'rations' }, `${d.state.rations} kumquats`)
    ),

    el('div', { class: `ledger ${net < 0 ? 'short' : 'over'}` },
      el('div', { class: 'big' }, `${signed(net)} a day`),
      el('div', { class: 'small' },
        `harvest ${n1(live.produced)} · eat ${n1(eat)}`,
        net < 0 ? ` · ${Math.max(1, Math.floor(d.state.rations / -net))} days of food left` : ''
      )
    ),

    held && el('div', { class: 'holding' },
      `Where does ${byId(held)!.name} work? Tap a sector.`),

    el('div', { class: 'sectors' }, open.map(sectorCard)),

    loose.length ? el('div', { class: 'sector loose' },
      el('div', { class: 'srow' }, el('span', { class: 'sname' }, 'Nobody has told them')),
      el('div', { class: 'crew' }, loose.map(v => chip(v.id)))
    ) : null,

    d.benched.length ? el('div', { class: 'benched' },
      d.benched.map(b => el('div', { class: 'bench' },
        el('span', { class: 'who' }, b.villager.name),
        el('span', { class: 'why' }, b.why)))
    ) : null,

    el('div', { class: 'actions' },
      // Named for what it actually does, not for solving the morning.
      // 'smart' keeps its one promise exactly — measured over 3799 mornings
      // it never once put a hostile pair on the same ground — but it ranks
      // sectors by the marginal value of a placement, so it crowds the best
      // ground and leaves about 3.6 rations a day on the table in 67% of
      // mornings. That headroom is the screen's reason to exist: the button
      // handles what the player cannot see (who cannot bear whom) and leaves
      // what they can (four people tripping over each other in the fields).
      // A button that solved the morning would delete the morning.
      el('button', { class: 'ghost', click: () => { d.autoAssign('smart'); held = null; redraw(); } },
        'Keep them apart'),
      el('button', { class: 'go', click: onStart }, 'Start the day')
    )
  );
}
