import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const chat = JSON.parse(readFileSync('src/content/chat.json', 'utf8'));
const templates = JSON.parse(readFileSync('src/content/templates.json', 'utf8'));
const keys = Object.keys(chat).filter(k => !k.startsWith('_'));

const ROLES = new Set(['slacker','worker','diva','other','quiet','a','b','mediator','holder','about','sick','goer','refuser']);
const SLOTS = new Set([...[...ROLES].map(r => r.toUpperCase()), 'MEM','DAY','DAYS','N','PLACE']);
const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/i;

test('every chat thread uses known roles', () => {
  for (const k of keys) for (const variant of chat[k]) for (const [role] of variant)
    assert.ok(ROLES.has(role), `${k}: unknown role "${role}"`);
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

test('every thread has at least two variants', () => {
  for (const k of keys) assert.ok(chat[k].length >= 2, `${k} needs a second variant`);
});
