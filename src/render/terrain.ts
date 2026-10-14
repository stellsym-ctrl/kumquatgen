/** Ground height is a function of x. One source of truth for walking,
 *  prop placement, structure anchoring and camera tilt. */
export const WORLD_W = 5200;
export const SEA_Y = 300;

const NODES: Array<[number, number]> = [
  [0,430],[480,438],[940,424],[1400,420],[1880,416],[2360,412],[2840,406],[3200,400],
  [3440,358],[3700,320],[3980,312],[4220,330],[4400,388],[4720,420],[5200,432]
];

export function groundY(x: number): number {
  const cx = Math.max(0, Math.min(WORLD_W, x));
  for (let i = 0; i < NODES.length - 1; i++) {
    const [x0, y0] = NODES[i]!, [x1, y1] = NODES[i + 1]!;
    if (cx <= x1) { const t = (cx - x0) / (x1 - x0); return y0 + (y1 - y0) * (t * t * (3 - 2 * t)); }
  }
  return NODES[NODES.length - 1]![1];
}

export type Terrain = 'sand' | 'grass' | 'rock';
export interface Location { id: string; name: string; a: number; b: number; terrain: Terrain; blurb: string }

export const LOCATIONS: Location[] = [
  { id:'beach',  name:'The Beach',  a:0,    b:940,  terrain:'sand',  blurb:'Driftwood, shells, and the wreck of whatever brought them here.' },
  { id:'fields', name:'The Fields', a:940,  b:2140, terrain:'grass', blurb:'Flat ground, good soil, and the only place rations come from.' },
  { id:'camp',   name:'The Camp',   a:2140, b:3240, terrain:'grass', blurb:'Where everyone sleeps and eats. Six people, one firepit, no privacy.' },
  { id:'ridge',  name:'The Ridge',  a:3240, b:4360, terrain:'rock',  blurb:'Loose rock and scrub. Nobody likes working here, which is why they get sent.' },
  { id:'dock',   name:'The Dock',   a:4360, b:5200, terrain:'sand',  blurb:'Where villagers leave for The Void, and where strangers arrive.' }
];

export const locationAt = (x: number): Location =>
  LOCATIONS.find(l => x >= l.a && x < l.b) ?? LOCATIONS[LOCATIONS.length - 1]!;
export const midOf = (l: Location) => (l.a + l.b) / 2;
