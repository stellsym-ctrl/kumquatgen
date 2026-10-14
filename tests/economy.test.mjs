import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const econ = readFileSync('src/sim/economy.ts', 'utf8');
const num = (name) => Number(econ.match(new RegExp(`${name}\\s*=\\s*([\\d.]+)`))[1]);

test('a calm island feeds itself', () => {
  // Six villagers at mean effort +0.14, zero stress, no feuds. If this ever
  // goes negative the game is unwinnable and every playtest is wasted.
  const base = num('BASE_YIELD'), eat = num('CONSUMPTION');
  const produced = 6 * base * (1 + 0.6 * 0.14);
  assert.ok(produced > 6 * eat,
    `baseline produces ${produced.toFixed(1)} vs ${6 * eat} consumed — unwinnable`);
});

test('a feuding sector is a real penalty, not a rounding error', () => {
  const hostile = Number(econ.match(/HOSTILE_MULTIPLIER\s*=\s*([\d.]+)/)[1]);
  assert.ok(hostile <= 0.5, 'a hostile sector must cost at least half its yield');
  assert.ok(hostile > 0, 'zero yield makes one bad pairing unrecoverable');
});

test('card costs are shocks, not the engine', () => {
  const cards = readFileSync('src/sim/cards.ts', 'utf8');
  const costs = [...cards.matchAll(/^\s+\w+:\s*(-?\d+),?\s*\/\//gm)].map(m => Number(m[1]));
  for (const c of costs)
    assert.ok(Math.abs(c) <= 20, `a single card moving ${c} rations outweighs a day of farming`);
});
