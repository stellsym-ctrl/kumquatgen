import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Run the module through tsx-free evaluation by checking behaviour contracts
// that the content rules depend on. Kept in plain JS so `npm test` needs no build.
const src = readFileSync('src/sim/names.ts', 'utf8');

test('names module declares a length cap that fits a speech bubble', () => {
  const m = src.match(/MAX_NAME\s*=\s*(\d+)/);
  assert.ok(m, 'MAX_NAME must exist');
  assert.ok(Number(m[1]) <= 16, 'names longer than ~16 chars break layout');
});

test('daily island uses a fixed canonical cast', () => {
  assert.match(src, /CANONICAL/, 'the shared daily island needs shared names');
});

test('travelling names are locked', () => {
  assert.match(src, /locked:\s*true/, 'adopted villagers must not be renameable');
});

test('templates avoid gendered pronouns', () => {
  const t = readFileSync('src/content/templates.json', 'utf8');
  const banned = /\b(he|she|him|her|his|hers)\b/i;
  for (const line of JSON.parse(t).grudge.concat(JSON.parse(t).labour, JSON.parse(t).vanity)) {
    assert.ok(!banned.test(line), `gendered pronoun in: ${line}`);
  }
});
