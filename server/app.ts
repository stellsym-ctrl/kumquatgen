/* ------------------------------------------------------------------ *
 * The server (D56): the daily leaderboard and The Void, on Cloudflare
 * Workers with D1. Everything here is storage and arithmetic; the
 * judging is the game's own code.
 *
 *   POST /api/run           { day, log }  -> { score, percentile, players }
 *   GET  /api/day/:day                    -> { players, histogram }
 *   POST /api/void          { code }      -> { ok }
 *   GET  /api/void?n=3                    -> [{ id, code }]
 *   POST /api/void/:id/adopt              -> { ok, code }
 *
 * A run is REPLAYED, never believed: the client posts its decisions and
 * the score is whatever the simulation makes of them. One run per player
 * per day counts toward the board (the first, since the daily island is
 * meant to be played blind); later ones are ranked but not stored.
 *
 * `handle` takes a `Store`, so the tests run the whole API against an
 * in-memory one and the worker hands it D1.
 * ------------------------------------------------------------------ */

import { replayDaily } from '../src/sim/replay.ts';
import { decodeTraveller } from '../src/sim/voidpool.ts';
import { TRAIT_TABLE } from '../src/sim/setup.ts';

export interface Store {
  /** Stores a run unless this player already has one today. */
  addRun(day: string, who: string, score: number, ended: string, days: number): Promise<boolean>;
  rank(day: string, score: number): Promise<{ below: number; equal: number; total: number }>;
  histogram(day: string): Promise<{ score: number; n: number }[]>;
  addVoid(code: string, origin: string, at: number): Promise<boolean>;
  drawVoid(n: number): Promise<{ id: number; code: string }[]>;
  adopt(id: number): Promise<string | null>;
}

const MAX_BODY = 32_000;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400'
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });
const fail = (reason: string, status = 400): Response => json({ ok: false, reason }, status);

/** The seed the client derives from the same date (`dailySeed`). */
export function seedOf(day: string): number | null {
  const m = DAY.exec(day); if (!m) return null;
  return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
}

/** Today and yesterday, UTC: a run finished just after midnight still counts
 *  for the island it was played on, and nothing older does. */
export function openDays(now: number): string[] {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [iso(now), iso(now - 86_400_000)];
}

async function body(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error('too large');
  return JSON.parse(text);
}

async function hash(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b).slice(0, 12)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function handle(req: Request, store: Store, now: number, who: string, salt = ''): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url), path = url.pathname;
  try {
    if (req.method === 'POST' && path === '/api/run') {
      const b = await body(req) as { day?: unknown; log?: unknown };
      const day = typeof b.day === 'string' ? b.day : '';
      const seed = seedOf(day);
      if (seed === null || !openDays(now).includes(day)) return fail('That island is closed.');
      const r = replayDaily(b.log, seed);
      if (!r.ok) return fail(r.reason, 422);
      // Ranked against everyone else BEFORE it is stored, ties counted half,
      // so a run is never compared with itself.
      const { below, equal, total } = await store.rank(day, r.score);
      const percentile = total ? (100 * (below + equal / 2)) / total : 100;
      // Anonymous and per-day, salted: the same person tomorrow is a
      // stranger, and the hash cannot be walked back to an address.
      const stored = await store.addRun(day, await hash(`${salt}|${who}|${day}`), r.score, r.ended, r.days);
      for (const code of r.sent) await store.addVoid(code, day, now);
      return json({ score: r.score, percentile, players: total + (stored ? 1 : 0) });
    }

    let m = /^\/api\/day\/([\d-]+)$/.exec(path);
    if (req.method === 'GET' && m) {
      const day = m[1]!; if (seedOf(day) === null) return fail('Not a day.');
      const h = await store.histogram(day);
      return json({ players: h.reduce((a, x) => a + x.n, 0), histogram: h });
    }

    if (req.method === 'POST' && path === '/api/void') {
      const b = await body(req) as { code?: unknown };
      if (typeof b.code !== 'string') return fail('No code.');
      const d = decodeTraveller(b.code, TRAIT_TABLE);
      if (!d.ok) return fail(d.reason, 422);
      return json({ ok: await store.addVoid(b.code, d.traveller.origin, now) });
    }

    if (req.method === 'GET' && path === '/api/void') {
      const n = Math.max(1, Math.min(6, Number.parseInt(url.searchParams.get('n') ?? '3', 10) || 3));
      return json(await store.drawVoid(n));
    }

    m = /^\/api\/void\/(\d{1,12})\/adopt$/.exec(path);
    if (req.method === 'POST' && m) {
      const code = await store.adopt(Number(m[1]));
      return code ? json({ ok: true, code }) : fail('Somebody else got there first.', 409);
    }

    return fail('Nothing here.', 404);
  } catch {
    return fail('That could not be read.');
  }
}

/* ------------------------------ stores ------------------------------ */

/** For tests and local runs. */
export class MemoryStore implements Store {
  runs: { day: string; who: string; score: number }[] = [];
  pool: { id: number; code: string; taken: boolean }[] = [];
  async addRun(day: string, who: string, score: number): Promise<boolean> {
    if (this.runs.some(r => r.day === day && r.who === who)) return false;
    this.runs.push({ day, who, score }); return true;
  }
  async rank(day: string, score: number) {
    const today = this.runs.filter(r => r.day === day);
    return { below: today.filter(r => r.score < score).length, equal: today.filter(r => r.score === score).length, total: today.length };
  }
  async histogram(day: string) {
    const h = new Map<number, number>();
    for (const r of this.runs) if (r.day === day) h.set(r.score, (h.get(r.score) ?? 0) + 1);
    return [...h].map(([score, n]) => ({ score, n })).sort((a, b) => a.score - b.score);
  }
  async addVoid(code: string): Promise<boolean> {
    if (this.pool.some(p => p.code === code)) return false;
    this.pool.push({ id: this.pool.length + 1, code, taken: false }); return true;
  }
  async drawVoid(n: number) { return this.pool.filter(p => !p.taken).slice(0, n).map(({ id, code }) => ({ id, code })); }
  async adopt(id: number) { const p = this.pool.find(q => q.id === id && !q.taken); if (!p) return null; p.taken = true; return p.code; }
}

/** The slice of D1 this uses, declared here so the build needs no
 *  Cloudflare type package. */
interface D1Stmt { bind(...v: unknown[]): D1Stmt; run(): Promise<{ meta: { changes: number } }>; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null> }
export interface D1 { prepare(q: string): D1Stmt }

export class D1Store implements Store {
  private db: D1;
  constructor(db: D1) { this.db = db; }
  async addRun(day: string, who: string, score: number, ended: string, days: number): Promise<boolean> {
    const r = await this.db.prepare('INSERT OR IGNORE INTO runs (day, who, score, ended, days) VALUES (?, ?, ?, ?, ?)')
      .bind(day, who, score, ended, days).run();
    return r.meta.changes > 0;
  }
  async rank(day: string, score: number) {
    const r = await this.db.prepare(
      'SELECT SUM(score < ?1) AS below, SUM(score = ?1) AS equal, COUNT(*) AS total FROM runs WHERE day = ?2'
    ).bind(score, day).first<{ below: number | null; equal: number | null; total: number }>();
    return { below: r?.below ?? 0, equal: r?.equal ?? 0, total: r?.total ?? 0 };
  }
  async histogram(day: string) {
    return (await this.db.prepare('SELECT score, COUNT(*) AS n FROM runs WHERE day = ? GROUP BY score ORDER BY score')
      .bind(day).all<{ score: number; n: number }>()).results;
  }
  async addVoid(code: string, origin: string, at: number): Promise<boolean> {
    const r = await this.db.prepare('INSERT OR IGNORE INTO void (code, origin, at) VALUES (?, ?, ?)').bind(code, origin, at).run();
    return r.meta.changes > 0;
  }
  async drawVoid(n: number) {
    return (await this.db.prepare('SELECT id, code FROM void WHERE taken = 0 ORDER BY random() LIMIT ?').bind(n).all<{ id: number; code: string }>()).results;
  }
  async adopt(id: number) {
    const r = await this.db.prepare('UPDATE void SET taken = 1 WHERE id = ? AND taken = 0 RETURNING code').bind(id).first<{ code: string }>();
    return r?.code ?? null;
  }
}
