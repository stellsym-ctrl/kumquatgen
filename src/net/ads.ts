/* ------------------------------------------------------------------ *
 * Rewarded ads (D58). Two placements, both on the evening screen, and
 * both on the right side of CLAUDE.md #5 — information and retries,
 * never the drama:
 *   - 'burnbook': a look at every live grievance and debt on the island.
 *   - 'rewind':   one redo of a day the medicine trek went wrong, once
 *                 per island.
 *
 * Web games serve rewarded ads through Google's H5 Games Ad Placement
 * API (`adBreak` with type 'reward'). VITE_ADS picks the source:
 *   unset              no ads: both offers are hidden, nothing loads
 *   'dev'              a two-second stand-in, for testing the flow
 *   'ca-pub-…'         the AdSense publisher id; the SDK loads on the
 *                      first offer shown, never at startup, so it costs
 *                      the first screen nothing (CLAUDE.md #4)
 * ------------------------------------------------------------------ */

export type Placement = 'burnbook' | 'rewind';

const SOURCE: string = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ADS ?? '').trim();

interface AdBreak {
  type: 'reward'; name: string;
  beforeReward: (show: () => void) => void;
  adDismissed: () => void; adViewed: () => void;
  adBreakDone: (info: { breakStatus: string }) => void;
}
type W = Window & { adsbygoogle?: unknown[]; adBreak?: (o: AdBreak) => void; adConfig?: (o: object) => void };

export const adsAvailable = (): boolean => SOURCE !== '';

let loading: Promise<void> | null = null;
/** Load the SDK once. Safe to call early, as a warm-up, when an offer is drawn. */
export function warmAds(): Promise<void> {
  if (!SOURCE || SOURCE === 'dev') return Promise.resolve();
  if (loading) return loading;
  const w = window as W;
  w.adsbygoogle = w.adsbygoogle ?? [];
  w.adBreak = w.adConfig = (o: object) => { w.adsbygoogle!.push(o); };
  loading = new Promise(ok => {
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(SOURCE)}`;
    s.dataset.adFrequencyHint = '30s';
    s.onload = s.onerror = () => ok();
    document.head.appendChild(s);
    w.adConfig!({ preloadAdBreaks: 'on', sound: 'on' });
  });
  return loading;
}

/** Show a rewarded ad. Resolves true only if it was watched to the end. */
export async function showRewarded(p: Placement): Promise<boolean> {
  if (!SOURCE) return false;
  if (SOURCE === 'dev') return devAd(p);
  await warmAds();
  const w = window as W;
  if (!w.adBreak) return false;
  return new Promise(resolve => {
    let done = false;
    const end = (v: boolean) => { if (!done) { done = true; resolve(v); } };
    w.adBreak!({
      type: 'reward', name: p,
      beforeReward: show => show(),
      adViewed: () => end(true),
      adDismissed: () => end(false),
      // No fill, capped, or blocked: the offer simply did not happen.
      adBreakDone: () => end(false)
    });
  });
}

function devAd(p: Placement): Promise<boolean> {
  return new Promise(resolve => {
    const o = document.createElement('div');
    o.className = 'devad';
    o.textContent = `Ad (${p}) — dev stand-in`;
    document.body.appendChild(o);
    setTimeout(() => { o.remove(); resolve(true); }, 2000);
  });
}
