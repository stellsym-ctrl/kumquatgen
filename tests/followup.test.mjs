// Follow-up cards (D62): a choice schedules a later card about the same people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyIsland } from '../src/sim/replay.ts';
import { PAYBACK_TEMPER } from '../src/sim/cards.ts';

test('covering a shift for someone is called in, by the same two people', () => {
  let scheduled = 0, dealt = 0, wrong = 0;
  for (let seed = 0; seed < 150; seed++) {
    const { d } = dailyIsland(31000 + seed), owed = [];
    let last;
    do {
      d.autoAssign('smart');
      while (!d.dayComplete) {
        const c = d.nextCard();
        if (c.kind === 'payback') {
          const i = owed.findIndex(o => o.slacker === c.roles.slacker && o.worker === c.roles.worker);
          if (i < 0) wrong++;
          else { assert.ok(d.state.day >= owed[i].day + 2, 'dealt before it was due'); dealt++; owed.splice(i, 1); }
        }
        const pick = c.options[0];
        if (c.kind === 'labour') {
          const w = d.everyone.find(v => v.id === c.roles.worker);
          if (w.axes.volatility >= PAYBACK_TEMPER) { scheduled++; owed.push({ ...c.roles, day: d.state.day }); }
        }
        d.choose(c, pick.id);
      }
      last = d.endDay();
    } while (!last.final);
  }
  assert.equal(wrong, 0, 'a payback card named people nobody owed');
  assert.ok(scheduled > 50, `only ${scheduled} scheduled`);
  // Some lapse — somebody is away, or the island ends first — but most land.
  assert.ok(dealt / scheduled > 0.6, `only ${dealt} of ${scheduled} follow-ups were dealt`);
});

test('yesterday\'s card kinds step back today', async () => {
  const { REPEAT_YESTERDAY } = await import('../src/sim/director.ts');
  assert.ok(REPEAT_YESTERDAY < 0.2);
  let days = 0, repeats = 0;
  for (let seed = 0; seed < 80; seed++) {
    const { d } = dailyIsland(32000 + seed); let last, yesterday = [];
    do {
      d.autoAssign('smart'); const today = [];
      while (!d.dayComplete) { const c = d.nextCard(); today.push(c.kind); d.choose(c, c.options[0].id); }
      days++; if (today.some(k => k !== 'sickness' && yesterday.includes(k))) repeats++;
      yesterday = today; last = d.endDay();
    } while (!last.final);
  }
  assert.ok(repeats / days < 0.35, `${Math.round(100 * repeats / days)}% of days repeat a kind from yesterday`);
});
