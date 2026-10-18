import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const chat = JSON.parse(readFileSync('src/content/chat.json', 'utf8'));
const templates = JSON.parse(readFileSync('src/content/templates.json', 'utf8'));
const keys = Object.keys(chat).filter(k => !k.startsWith('_'));

const ROLES = new Set(['slacker','worker','diva','other','quiet','a','b','mediator','holder','about','sick','goer','refuser','show','teller','subject','walker','lost','goer','refuser','leaver','closest','anchor','warm','back','against','forThem','finder','holder','witness','target','parentA','parentB','taker','child','debtor','creditor','friend','third','partner','helper','asker','taker','promiser','giver','thanked','accuser','neutral','swing']);
const SLOTS = new Set([...[...ROLES].map(r => r.toUpperCase()), 'MEM','DAY','DAYS','N','PLACE','ODDS','CROWD','KEEN','WHY','STRANGER','YES','OF','WEIGHT','SINCE','CHILD']);
const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/i;

test('every chat thread uses known roles', () => {
  for (const k of keys) for (const variant of chat[k]) for (const [role] of variant)
    assert.ok(ROLES.has(role), `${k}: unknown role "${role}"`);
});

const ROLES_BY_KIND = {
  labour:    ['slacker', 'worker', 'other'],
  payback:   ['slacker', 'worker', 'other'],
  yes:       ['helper', 'asker', 'taker', 'other'],
  promise:   ['asker', 'promiser', 'other'],
  basket:    ['giver', 'thanked', 'accuser', 'other'],
  dinner:    ['giver', 'thanked', 'accuser', 'other'],
  credit:    ['show', 'worker', 'other'],
  campaign:  ['holder', 'target', 'neutral', 'swing', 'other'],
  blanket:   ['a', 'b', 'friend', 'other'],
  vanity:    ['diva', 'other'],
  cleanse:   ['diva', 'quiet', 'other'],
  mediation: ['a', 'b', 'mediator', 'other'],
  grudge:    ['holder', 'about', 'other'],
  spectacle: ['show', 'other'],
  exposure:  ['teller', 'subject', 'other'],
  vanishing: ['walker', 'other'],
  missing:   ['lost', 'goer', 'refuser', 'other'],
  seclusion: ['leaver', 'closest', 'other'],
  newcomer:  ['anchor', 'warm', 'other'],
  returning: ['back', 'against', 'forThem', 'other'],
  knife:     ['finder', 'target', 'other'],
  reckoning: ['holder', 'target', 'witness', 'other'],
  procreate: ['parentA', 'parentB', 'other'],
  orphan:    ['taker', 'other', 'child'],
  child:     ['taker', 'other'],
  sickness:  ['sick', 'goer', 'refuser', 'other'],
  favour:    ['debtor', 'creditor', 'friend', 'other'],
  ultimatum: ['holder', 'target', 'witness', 'other'],
  storm:     ['goer', 'third', 'partner', 'other'],
  confession:['goer', 'partner', 'third', 'other'],
  foundout:  ['goer', 'partner', 'third', 'other']
};
const MEMORY_SLOTS = ['MEM', 'DAY', 'DAYS'];
// Slots a card sets itself, beyond its roles and the memory ones. Declared
// per kind rather than waved through globally, so a thread still cannot
// reference a slot its own card never provides.
const EXTRA_SLOTS_BY_KIND = {
  spectacle: ['ODDS', 'CROWD'],
  missing: ['DAYS', 'KEEN'],
  seclusion: ['WHY'],
  newcomer: ['STRANGER'],
  returning: ['YES', 'OF'],
  knife: ['TARGET'],
  reckoning: ['WEIGHT'],
  procreate: ['SINCE', 'DAYS'],
  orphan: ['CHILD'],
  favour: ['ODDS'],
  ultimatum: ['WEIGHT']
};

test('each thread only uses roles its card actually casts', () => {
  for (const k of keys) {
    const kind = k.split('.')[0];
    const allowed = new Set(ROLES_BY_KIND[kind]);
    assert.ok(allowed.size, `no role set declared for kind "${kind}"`);
    for (const variant of chat[k]) for (const [role] of variant)
      assert.ok(allowed.has(role), `${k}: role "${role}" is not cast by ${kind} cards`);
  }
});

// Cards that hand the report a remembered thing. `exposure` joined `grudge`
// here: it is built FROM a ripe memory and sets MEM and DAY on the card, so
// its threads can quote the Burn Book the same way.
const MEMORY_CARDS = ['grudge.', 'exposure.', 'missing.', 'procreate.', 'favour.'];

test('only memory cards reference a remembered thing', () => {
  for (const k of keys) {
    if (MEMORY_CARDS.some(p => k.startsWith(p))) continue;
    for (const variant of chat[k]) for (const [, line] of variant)
      for (const slot of MEMORY_SLOTS)
        assert.ok(!line.includes(`{${slot}}`),
          `${k}: {${slot}} has no value outside grudge cards — it would render literally. Line: ${line}`);
  }
});

test('threads only name roles their own card casts', () => {
  for (const k of keys) {
    const kind = k.split('.')[0];
    const allowed = new Set([
      ...ROLES_BY_KIND[kind].map(r => r.toUpperCase()),
      ...(EXTRA_SLOTS_BY_KIND[kind] ?? [])
    ]);
    for (const variant of chat[k]) for (const [, line] of variant)
      for (const m of line.matchAll(/\{([A-Z_]+)(?:\|[a-z]+)?\}/g))
        if (!MEMORY_SLOTS.includes(m[1]))
          assert.ok(allowed.has(m[1]), `${k}: {${m[1]}} is not a role on ${kind} cards`);
  }
});

test('every slot in content is one the report provides', () => {
  const lines = [
    ...keys.flatMap(k => chat[k].flatMap(v => v.map(([, line]) => line))),
    ...Object.entries(templates).filter(([k]) => !k.startsWith('_')).flatMap(([, v]) => v)
  ];
  for (const line of lines)
    for (const m of line.matchAll(/\{([A-Z_]+)(?:\|[a-z]+)?\}/g))
      assert.ok(SLOTS.has(m[1]), `unknown slot {${m[1]}} in: ${line}`);
});

test('no gendered pronouns anywhere in content', () => {
  const lines = [
    ...keys.flatMap(k => chat[k].flatMap(v => v.map(([, line]) => line))),
    ...Object.entries(templates).filter(([k]) => !k.startsWith('_')).flatMap(([, v]) => v)
  ];
  for (const line of lines) assert.ok(!GENDERED.test(line), `gendered pronoun in: ${line}`);
});

test('no bare "{N} day" constructions — use {DAYS}', () => {
  const lines = keys.flatMap(k => chat[k].flatMap(v => v.map(([, l]) => l)));
  for (const line of lines) assert.ok(!/\{N\}\s+days?\b/.test(line), `pluralization bug: ${line}`);
});

test('every thread has enough variants to avoid repeating within a run', () => {
  for (const k of keys) assert.ok(chat[k].length >= 4, `${k} has only ${chat[k].length} variants`);
});

test('no copy reused across different threads', () => {
  // A line repeated INSIDE one thread is a deliberate device ("it went fine",
  // said twice). The same line showing up in two threads is laziness.
  const seen = new Map();
  for (const k of keys) chat[k].forEach((variant, vi) => {
    const id = `${k}#${vi}`;
    for (const [, line] of new Map(variant.map(([, l]) => [l, true])).keys()
      ? [...new Set(variant.map(([, l]) => l))].map(l => [null, l]) : []) {
      const prev = seen.get(line);
      assert.ok(!prev || prev === id || line.length < 14,
        `same line in ${prev} and ${id}: ${line}`);
      seen.set(line, id);
    }
  });
});
