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

const start = DESK_BY_ID.get("vilaoui-02");
if (!start) failures.push("missing vilaoui desk");

for (const box of Object.values(MAILBOXES)) {
  const from = start ?? { seatX: -17.4, seatZ: -15.8 };
  const path = findPath(from.seatX, from.seatZ, box.standX, box.standZ, grid);
  if (path.length === 0) failures.push(`no path to ${box.id}`);
}

const toOffice = findPath(-17.4, -15.8, -1.15, 2.15, grid);
if (toOffice.length === 0) failures.push("no path from Salle Vilaoui to Bureau de Léo");

const bedrock = findPath(13.2, -15.6, -1.15, 2.15, grid);
if (bedrock.length === 0) failures.push("no path from Salle Bedrock to the waiting area");

const recube = findPath(-5.4, 16.2, 17.6, 0.4, grid);
if (recube.length === 0) failures.push("no path from Salle Recube to Salle PalaJava");

const speak = findPath(-1.15, 2.15, 0, -0.45, grid);
if (speak.length === 0) failures.push("no path from the waiting line to Léo's desk");

const hector = findPath(3.25, -2.57, -17.4, -15.8, grid);
if (hector.length === 0) failures.push("no path from Hector's desk to Salle Vilaoui");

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
