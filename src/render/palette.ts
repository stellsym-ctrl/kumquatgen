/** Four palettes interpolated across every element at once. */
export interface Palette {
  skyTop: string; skyMid: string; skyLow: string; sun: string;
  sea: string; seaLit: string; far: string; far2: string; mid: string;
  grass: string; leaf: string; sand: string; sand2: string; rock: string;
  amb: string; fog: string;
  sunR: number; sunX: number; sunY: number; ambA: number; night: number;
  shadow: string;
}
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export const PALETTES: Record<TimeOfDay, Palette> = {
  dawn:  { skyTop:'#2E4466', skyMid:'#8A6E86', skyLow:'#E7A579', sun:'#FFD9A8', sea:'#3E5F72', seaLit:'#C99A7C', far:'#4A5E6B', far2:'#3C5260', mid:'#39563F', grass:'#4E7350', leaf:'#3A5C3E', sand:'#C3A585', sand2:'#A98D70', rock:'#6E7076', amb:'#FFC79A', fog:'#C79A86', sunR:120, sunX:.18, sunY:.30, ambA:.22, night:0,   shadow:'rgba(40,30,60,.30)' },
  day:   { skyTop:'#4E93C4', skyMid:'#9DC9DE', skyLow:'#DCEDE8', sun:'#FFF3C8', sea:'#4E8C96', seaLit:'#BFE6E0', far:'#7E9C85', far2:'#6A8A74', mid:'#4F7A4E', grass:'#8FB577', leaf:'#4F7A4E', sand:'#E6D7B4', sand2:'#CDB68F', rock:'#A3A398', amb:'#FFFBE8', fog:'#CFE4E2', sunR:80,  sunX:.74, sunY:.14, ambA:.10, night:0,   shadow:'rgba(30,45,40,.26)' },
  dusk:  { skyTop:'#243358', skyMid:'#7A4C72', skyLow:'#E08A54', sun:'#FFBC6E', sea:'#2F4A62', seaLit:'#E0996A', far:'#3E4A62', far2:'#333E55', mid:'#2E4638', grass:'#4A6049', leaf:'#334E38', sand:'#B08F6E', sand2:'#8E7259', rock:'#625F68', amb:'#FFAE6A', fog:'#B5765C', sunR:140, sunX:.08, sunY:.34, ambA:.26, night:.1,  shadow:'rgba(30,20,50,.36)' },
  night: { skyTop:'#0A1326', skyMid:'#13213C', skyLow:'#20314E', sun:'#DCE6F5', sea:'#132439', seaLit:'#5E7FA8', far:'#1A2436', far2:'#141C2B', mid:'#182A22', grass:'#23382B', leaf:'#1E3326', sand:'#4C4536', sand2:'#3A3529', rock:'#3A3C46', amb:'#9FC0E8', fog:'#2A3A52', sunR:40,  sunX:.80, sunY:.12, ambA:.14, night:1,   shadow:'rgba(5,10,25,.42)' }
};

const hex = (h: string): [number, number, number] =>
  [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function blend(a: Palette, b: Palette, t: number): Palette {
  const out = {} as Palette;
  for (const k of Object.keys(a) as (keyof Palette)[]) {
    const va = a[k], vb = b[k];
    if (typeof va === 'number' && typeof vb === 'number') (out[k] as number) = lerp(va, vb, t);
    else if (typeof va === 'string' && va.startsWith('#')) {
      const [r1,g1,b1] = hex(va), [r2,g2,b2] = hex(vb as string);
      (out[k] as string) = `rgb(${Math.round(lerp(r1,r2,t))},${Math.round(lerp(g1,g2,t))},${Math.round(lerp(b1,b2,t))})`;
    } else (out[k] as string) = (t < .5 ? va : vb) as string;
  }
  return out;
}

export function shade(rgb: string, amt: number): string {
  const c = rgb.match(/\d+/g)!.map(Number);
  return `rgb(${c.map(v => Math.max(0, Math.min(255, Math.round(v * amt)))).join(',')})`;
}
