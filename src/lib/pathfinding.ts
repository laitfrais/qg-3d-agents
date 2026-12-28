import {
  cellCenter,
  getNavGrid,
  isCellFree,
  lineOfSight,
  nearestFreeCell,
  type NavGrid,
} from "./nav-grid";

type Node = {
  col: number;
  row: number;
  g: number;
  f: number;
  parent: number;
};

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function key(col: number, row: number, cols: number): number {
  return row * cols + col;
}

function heuristic(ac: number, ar: number, bc: number, br: number): number {
  const dx = Math.abs(ac - bc);
  const dz = Math.abs(ar - br);
  return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
}

export function findPath(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  grid: NavGrid = getNavGrid(),
): Array<{ x: number; z: number }> {
  const start = nearestFreeCell(grid, fromX, fromZ);
  const goal = nearestFreeCell(grid, toX, toZ);
  if (!start || !goal) return [];
  if (start.col === goal.col && start.row === goal.row) {
    const point = cellCenter(goal.col, goal.row);
    return [point];
  }

  const cols = grid.cols;
  const open: Node[] = [];
  const best = new Map<number, number>();
  const closed = new Set<number>();
  const startKey = key(start.col, start.row, cols);
  open.push({
    col: start.col,
    row: start.row,
    g: 0,
    f: heuristic(start.col, start.row, goal.col, goal.row),
    parent: -1,
  });
  best.set(startKey, 0);
  const parents = new Map<number, number>();
  const coords = new Map<number, { col: number; row: number }>();
  coords.set(startKey, start);

  let found = -1;
  let guard = 0;
  while (open.length > 0 && guard < 60000) {
    guard += 1;
    let bestIndex = 0;
    for (let i = 1; i < open.length; i += 1) {
      if (open[i].f < open[bestIndex].f) bestIndex = i;
    }
    const current = open.splice(bestIndex, 1)[0];
    const currentKey = key(current.col, current.row, cols);
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);
    if (current.col === goal.col && current.row === goal.row) {
      found = currentKey;
      break;
    }
    for (const [dx, dz, cost] of DIRS) {
      const nc = current.col + dx;
      const nr = current.row + dz;
      if (!isCellFree(grid, nc, nr)) continue;
      if (dx !== 0 && dz !== 0) {
        if (!isCellFree(grid, current.col + dx, current.row) || !isCellFree(grid, current.col, current.row + dz)) {
          continue;
        }
      }
      const nk = key(nc, nr, cols);
      if (closed.has(nk)) continue;
      const g = current.g + cost;
      const prev = best.get(nk);
      if (prev !== undefined && g >= prev) continue;
      best.set(nk, g);
      parents.set(nk, currentKey);
      coords.set(nk, { col: nc, row: nr });
      open.push({
        col: nc,
        row: nr,
        g,
        f: g + heuristic(nc, nr, goal.col, goal.row),
        parent: currentKey,
      });
    }
  }

  if (found < 0) return [];
  const cells: Array<{ col: number; row: number }> = [];
  let cursor = found;
  while (cursor !== startKey) {
    const coord = coords.get(cursor);
    if (!coord) break;
    cells.push(coord);
    const parent = parents.get(cursor);
    if (parent === undefined) break;
    cursor = parent;
  }
  cells.push(start);
  cells.reverse();
  const raw = cells.map((cell) => cellCenter(cell.col, cell.row));
  return smoothPath(raw, grid);
}

export function smoothPath(
  points: Array<{ x: number; z: number }>,
  grid: NavGrid = getNavGrid(),
): Array<{ x: number; z: number }> {
  if (points.length <= 2) return points;
  const smoothed: Array<{ x: number; z: number }> = [points[0]];
  let anchor = 0;
  for (let i = 2; i < points.length; i += 1) {
    if (!lineOfSight(grid, points[anchor].x, points[anchor].z, points[i].x, points[i].z)) {
      smoothed.push(points[i - 1]);
      anchor = i - 1;
    }
  }
  smoothed.push(points[points.length - 1]);
  return smoothed;
}
