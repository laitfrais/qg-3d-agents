import { DESKS, MAILBOXES, SPEAK_SLOT } from "../src/lib/office-plan";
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

const vilaoui = DESK_BY_ID.get("vilaoui-02");
if (!vilaoui) failures.push("missing vilaoui desk");

for (const box of Object.values(MAILBOXES)) {
  const path = findPath(vilaoui!.seatX, vilaoui!.seatZ, box.standX, box.standZ, grid);
  if (path.length === 0) failures.push(`no path to ${box.id}`);
}

const between: Array<[string, string]> = [
  ["recube-ops-01", "palajava-01"],
  ["leo-hector", "vilaoui-02"],
  ["direction-01", "perso-01"],
  ["bedrock-pb-01", "recube-ops-02"],
];
for (const [a, b] of between) {
  const from = DESK_BY_ID.get(a)!;
  const to = DESK_BY_ID.get(b)!;
  if (findPath(from.seatX, from.seatZ, to.seatX, to.seatZ, grid).length === 0) failures.push(`no path from ${a} to ${b}`);
}

for (const slot of DESKS) {
  if (findPath(slot.seatX, slot.seatZ, SPEAK_SLOT.x, SPEAK_SLOT.z, grid).length === 0) {
    failures.push(`no path from ${slot.id} to Léo's desk`);
  }
}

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
