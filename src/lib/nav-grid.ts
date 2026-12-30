import { NAV, WALL_BOXES, pointInAabb, pointWalkableBase, type Aabb } from "./building-plan";
import { FURNITURE_OBSTACLES } from "./furniture-plan";

export type NavGrid = {
  cols: number;
  rows: number;
  blocked: Uint8Array;
};

function idx(col: number, row: number): number {
  return row * NAV.cols + col;
}

export function cellCenter(col: number, row: number): { x: number; z: number } {
  return {
    x: NAV.originX + (col + 0.5) * NAV.cell,
    z: NAV.originZ + (row + 0.5) * NAV.cell,
  };
}

export function worldToCell(x: number, z: number): { col: number; row: number } {
  return {
    col: Math.floor((x - NAV.originX) / NAV.cell),
    row: Math.floor((z - NAV.originZ) / NAV.cell),
  };
}

function blockedBy(x: number, z: number, boxes: Aabb[], margin: number): boolean {
  return boxes.some((box) => pointInAabb(x, z, box, margin));
}

let extraDesks: Aabb[] = [];
let extraSolids: Aabb[] = [];
let extraKey = "";

/** Furniture that depends on the data (team desks): desks block agents, desks and chairs the walk mode. */
export function setExtraObstacles(desks: Aabb[], chairs: Aabb[] = []): void {
  const key = [...desks, ...chairs].map((box) => box.id).join();
  if (key === extraKey) return;
  extraKey = key;
  extraDesks = desks;
  extraSolids = [...desks, ...chairs];
  cached = null;
}

export function getExtraSolids(): Aabb[] {
  return extraSolids;
}

export function buildNavGrid(): NavGrid {
  const blocked = new Uint8Array(NAV.cols * NAV.rows);
  const obstacles = [...WALL_BOXES, ...FURNITURE_OBSTACLES, ...extraDesks];
  for (let row = 0; row < NAV.rows; row += 1) {
    for (let col = 0; col < NAV.cols; col += 1) {
      const { x, z } = cellCenter(col, row);
      const free =
        pointWalkableBase(x, z) && !blockedBy(x, z, obstacles, NAV.margin);
      blocked[idx(col, row)] = free ? 0 : 1;
    }
  }
  return { cols: NAV.cols, rows: NAV.rows, blocked };
}

let cached: NavGrid | null = null;

export function getNavGrid(): NavGrid {
  if (!cached) cached = buildNavGrid();
  return cached;
}

export function isCellFree(grid: NavGrid, col: number, row: number): boolean {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return false;
  return grid.blocked[idx(col, row)] === 0;
}

export function nearestFreeCell(
  grid: NavGrid,
  x: number,
  z: number,
): { col: number; row: number } | null {
  const start = worldToCell(x, z);
  if (isCellFree(grid, start.col, start.row)) return start;
  for (let radius = 1; radius <= 16; radius += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const col = start.col + dx;
        const row = start.row + dz;
        if (isCellFree(grid, col, row)) return { col, row };
      }
    }
  }
  return null;
}

export function lineOfSight(
  grid: NavGrid,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(dist / (NAV.cell * 0.5)));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    const cell = worldToCell(x, z);
    if (!isCellFree(grid, cell.col, cell.row)) return false;
  }
  return true;
}
