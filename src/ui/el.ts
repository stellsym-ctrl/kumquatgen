/* ------------------------------------------------------------------ *
 * The whole UI toolkit. Forty lines, no framework.
 *
 * Every screen re-renders itself completely whenever anything changes.
 * At eight villagers and five sectors there is nothing here worth
 * diffing, and a full redraw means the screen cannot hold a stale copy
 * of the simulation — which, given that the simulation is the thing
 * being debugged, is worth more than the frames it costs.
 * ------------------------------------------------------------------ */

type Kids = string | Node | null | undefined | false | Kids[];

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | ((e: Event) => void)> = {},
  ...kids: Kids[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (typeof v === 'function') node.addEventListener(k, v as (e: Event) => void);
    else if (k === 'class') node.className = String(v);
    else node.setAttribute(k, String(v));
  }
  add(node, kids);
  return node;
}

function add(parent: Node, kids: Kids[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(parent, k);
    else parent.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  }
}

/** Replace a container's contents in one go. */
export function mount(into: HTMLElement, ...kids: Kids[]): void {
  into.replaceChildren();
  add(into, kids);
}

/** One decimal, and a sign when the sign is the point. */
export const n1 = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
export const signed = (x: number): string => (x >= 0 ? '+' : '') + n1(x);
