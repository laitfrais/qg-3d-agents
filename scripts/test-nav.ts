import { MAILBOXES } from "../src/lib/office-plan";
import { SEED_WORLD } from "../src/lib/seed-world";
import { DESK_BY_ID } from "../src/lib/office-plan";
import { findPath } from "../src/lib/pathfinding";
import { getNavGrid, isCellFree, nearestFreeCell } from "../src/lib/nav-grid";
import { NAV } from "../src/lib/building-plan";

const grid = getNavGrid();
let free = 0;
for (let i = 0; i < grid.blocked.length; i += 1) if (grid.blocked[i] === 0) free += 1;

const failures: string[] = [];

for (const agent of SEED_WORLD.agents) {
  const desk = DESK_BY_ID.get(agent.deskSlot);
  if (!desk) {
    failures.push(`missing desk ${agent.deskSlot}`);
    continue;
  }
  const cell = nearestFreeCell(grid, desk.seatX, desk.seatZ);
  if (!cell || !isCellFree(grid, cell.col, cell.row)) {
    failures.push(`seat blocked for ${agent.name}`);
  }
}

const reception = DESK_BY_ID.get("reception-01");
if (!reception) failures.push("missing reception desk");

for (const box of Object.values(MAILBOXES)) {
  const from = reception ?? { seatX: -20, seatZ: 16 };
  const path = findPath(from.seatX, from.seatZ, box.standX, box.standZ, grid);
  if (path.length === 0) failures.push(`no path to ${box.id}`);
}

const cross = findPath(-20, -12, 20, 10, grid);
if (cross.length === 0) failures.push("no path from Aile Vilaoui to kitchen");

const meeting = findPath(-20, 15, 8.6, -14.6, grid);
if (meeting.length === 0) failures.push("no path from reception to meeting");

console.log(
  JSON.stringify(
    {
      cells: NAV.cols * NAV.rows,
      free,
      failures,
    },
    null,
    2,
  ),
);

if (failures.length > 0) process.exit(1);
