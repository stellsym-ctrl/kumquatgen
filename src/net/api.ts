/* ------------------------------------------------------------------ *
 * The client side of the server (D56). Two things go over the wire:
 * a finished daily run, for the leaderboard, and Void codes.
 *
 * Every call is optional. With no server configured (VITE_API unset),
 * offline, or slow, each resolves to null and the game carries on without
 * the extra — nothing in play ever waits on the network.
 * ------------------------------------------------------------------ */

import type { RunLog } from '../sim/replay.ts';

const BASE: string = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API ?? '').replace(/\/$/, '');
const TIMEOUT = 6000;

export interface Standing {
  score: number;
  /** Share of today's islands this one beat, 0-100, ties counted half. */
  percentile: number;
  players: number;
}
export interface Stranger { id: number; code: string }

async function call<T>(path: string, init?: RequestInit): Promise<T | null> {
  if (!BASE) return null;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(`${BASE}${path}`, { ...init, signal: ctl.signal, headers: { 'content-type': 'application/json' } });
    return r.ok ? (await r.json()) as T : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Post today's run; the server replays it and answers with where it
 *  stands among everyone else's. */
export const postRun = (day: string, log: RunLog): Promise<Standing | null> =>
  call<Standing>('/api/run', { method: 'POST', body: JSON.stringify({ day, log }) });

/** Send a villager's code into the shared pool. */
export const sendToVoid = (code: string): Promise<{ ok: boolean } | null> =>
  call('/api/void', { method: 'POST', body: JSON.stringify({ code }) });

/** A few strangers from other islands, not yet adopted. */
export const drawFromVoid = (n = 3): Promise<Stranger[] | null> =>
  call<Stranger[]>(`/api/void?n=${n}`);

/** Claim one. Only the first player to ask gets them. */
export const adoptFromVoid = (id: number): Promise<{ ok: boolean; code?: string } | null> =>
  call(`/api/void/${id}/adopt`, { method: 'POST' });
