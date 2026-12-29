/*
 * Screen-space declutter of the agent tags. Each tag asks for its natural spot
 * every frame; a tag yields to the ones that rank before it and to the HUD panels
 * marked data-label-avoid, moving up (or down when the top bar is in the way).
 */

export type Rect = { left: number; top: number; right: number; bottom: number };

const GAP = 4;
/** Extra clearance kept around the HUD panels. */
const PANEL_MARGIN = 10;
/** Screen band covered by the top HUD buttons. */
const HUD_HEIGHT = 56;
const placed = new Map<string, { rank: number; rect: Rect }>();
let panels: Rect[] = [];
let panelsAt = 0;

function panelRects(canvas: HTMLElement, now: number): Rect[] {
  if (now - panelsAt < 300) return panels;
  panelsAt = now;
  const origin = canvas.getBoundingClientRect();
  panels = [...document.querySelectorAll("[data-label-avoid]")].map((node) => {
    const box = node.getBoundingClientRect();
    return {
      left: box.left - origin.left - PANEL_MARGIN,
      top: box.top - origin.top - PANEL_MARGIN,
      right: box.right - origin.left + PANEL_MARGIN,
      bottom: box.bottom - origin.top + PANEL_MARGIN,
    };
  });
  return panels;
}

const hits = (a: Rect, b: Rect) =>
  a.left < b.right + GAP && a.right > b.left - GAP && a.top < b.bottom + GAP && a.bottom > b.top - GAP;

export function releaseLabel(id: string) {
  placed.delete(id);
}

/**
 * Returns how far (screen pixels, down positive) the tag must move from `wanted`.
 * `hidden`: no free spot exists and the tag would sit under a HUD panel.
 */
export function placeLabel(id: string, rank: number, wanted: Rect, canvas: HTMLElement): { dx: number; dy: number; hidden: boolean } {
  const now = performance.now();
  const taken = [...panelRects(canvas, now)];
  for (const [other, entry] of placed) {
    if (other === id) continue;
    if (entry.rank < rank || (entry.rank === rank && other < id)) taken.push(entry.rect);
  }
  const width = wanted.right - wanted.left;
  const height = wanted.bottom - wanted.top;
  const free = (left: number, top: number) => {
    const rect = { left, top, right: left + width, bottom: top + height };
    return top >= HUD_HEIGHT && !taken.some((box) => hits(rect, box)) ? rect : null;
  };
  // Candidate spots: the natural one, then flush against whatever is in the way.
  const start = Math.max(wanted.top, HUD_HEIGHT);
  const tops = [start, ...taken.flatMap((box) => [box.top - height - GAP - 0.5, box.bottom + GAP + 0.5])];
  const lefts = [wanted.left, ...taken.flatMap((box) => [box.left - width - GAP - 0.5, box.right + GAP + 0.5])];
  let best: Rect | null = null;
  let cost = Infinity;
  for (const left of lefts) {
    for (const top of tops) {
      // Sideways moves cost more: a tag reads best straight above its agent.
      const price = Math.abs(left - wanted.left) * 1.6 + Math.abs(top - start);
      if (price >= cost) continue;
      const rect = free(left, top);
      if (rect) {
        best = rect;
        cost = price;
      }
    }
  }
  if (!best && panelRects(canvas, now).some((box) => hits(wanted, box))) {
    placed.delete(id);
    return { dx: 0, dy: 0, hidden: true };
  }
  const rect = best ?? wanted;
  placed.set(id, { rank, rect });
  return { dx: rect.left - wanted.left, dy: rect.top - wanted.top, hidden: false };
}
