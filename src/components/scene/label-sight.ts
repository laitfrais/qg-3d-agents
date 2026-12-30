/*
 * Seated at the desk, what stands between Léo and an agent: nothing, glass, or a
 * solid wall. Read from WALLS, whose doorways are already gaps.
 */

import { WALLS, type WallSeg } from "@/lib/building-plan";

export type Sight = "clear" | "glass" | "wall";

export function isGlassWall(id: string): boolean {
  return id.startsWith("leo-s") || id.startsWith("leo-e") || id.startsWith("perso-e") || id.startsWith("vilaoui-s");
}

/** Where the segment from (ax, az) to (bx, bz) crosses the wall, seen from above. */
function crosses(wall: WallSeg, ax: number, az: number, bx: number, bz: number): boolean {
  const horizontal = wall.az === wall.bz;
  const [from, to, at] = horizontal ? [az, bz, wall.az] : [ax, bx, wall.ax];
  if ((from - at) * (to - at) >= 0) return false;
  const t = (at - from) / (to - from);
  const along = horizontal ? ax + (bx - ax) * t : az + (bz - az) * t;
  const [start, end] = horizontal ? [wall.ax, wall.bx] : [wall.az, wall.bz];
  return along >= Math.min(start, end) && along <= Math.max(start, end);
}

export function sightFrom(ax: number, az: number, bx: number, bz: number): Sight {
  let result: Sight = "clear";
  for (const wall of WALLS) {
    if (!crosses(wall, ax, az, bx, bz)) continue;
    if (!isGlassWall(wall.id)) return "wall";
    result = "glass";
  }
  return result;
}
