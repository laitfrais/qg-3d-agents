import { pointInAabb, pointWalkableBase, WALL_BOXES, DOORWAYS, ZONE_BOUNDS, type Aabb } from "../src/lib/building-plan";
import { FIRST_PERSON_OBSTACLES, FURNITURE, footprint, onFloor, besideSeat } from "../src/lib/furniture-plan";
import { getExtraSolids, getNavGrid, setExtraObstacles } from "../src/lib/nav-grid";
import { BREAK_SPOTS, DESKS, SPEAK_SLOT, WAIT_SLOTS } from "../src/lib/office-plan";
import { findPath } from "../src/lib/pathfinding";
import { SEED_TEAM } from "../src/lib/seed-team";
import { mapTeamRows, teamDisplayName, teamMemberKey } from "../src/lib/team";
import { TEAM_SLOTS, assignTeamSlots, teamChairBox, teamDeskBox } from "../src/lib/team-slots";
import { validateTeamSync } from "../src/lib/team-validate";

const failures: string[] = [];
let checks = 0;
function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

const member = {
  handle: "Com_Multi",
  project: "paladium-java",
  room_id: "palajava",
  role: "Communication",
  skin_url: "https://textures.minecraft.net/texture/abc123",
  current_work: "Annonce Java",
  notion_url: "https://app.notion.com/p/exemple",
  absent: false,
};
const sync = (...members: unknown[]) => validateTeamSync({ type: "team_sync", members });
const refused = (name: string, change: Record<string, unknown>) => expect(name, !sync({ ...member, ...change }).ok);

expect("accepte un membre valide", sync(member).ok);
refused("refuse un motif d'absence", { absence_reason: "vacances" });
refused("refuse un e-mail en champ", { email: "a@b.fr" });
refused("refuse un identifiant Slack", { slack_user_id: "U000" });
refused("refuse un e-mail dans la tâche", { current_work: "écrire à a@example.com" });
refused("refuse un téléphone", { current_work: "appeler 06 12 34 56 78" });
refused("refuse un motif médical", { current_work: "Absent, malade" });
refused("refuse une tâche trop longue", { current_work: "x".repeat(141) });
refused("refuse un skin http", { skin_url: "http://textures.minecraft.net/texture/a" });
refused("refuse un autre hôte de skin", { skin_url: "https://example.com/a.png" });
refused("refuse un hôte déguisé", { skin_url: "https://textures.minecraft.net.example.com/a" });
refused("refuse des identifiants dans l'URL", { skin_url: "https://u:p@textures.minecraft.net/a" });
refused("refuse un port", { skin_url: "https://textures.minecraft.net:8443/a" });
refused("refuse un lien hors Notion", { notion_url: "https://example.com/p" });
refused("refuse un pseudo avec chemin", { handle: "../secret" });
refused("refuse une salle inconnue", { room_id: "leo" });
refused("refuse un projet inconnu", { project: "autre" });
refused("refuse une absence textuelle", { absent: "congé" });
expect("accepte le skin NationsGlory", sync({ ...member, skin_url: "https://skins.nationsglory.fr/skin?username=Com_Multi" }).ok);
expect("refuse une liste vide", !sync().ok);
expect("refuse un doublon", !sync(member, member).ok);
expect("refuse un champ en trop", !validateTeamSync({ type: "team_sync", members: [member], note: "x" }).ok);

const second = { ...member, project: "paladium-bedrock", room_id: "bedrock", current_work: "Bande-annonce Bedrock" };
expect("accepte un prénom", sync({ ...member, first_name: "Alix" }).ok);
refused("refuse un prénom trop long", { first_name: "x".repeat(41) });
refused("refuse un e-mail en prénom", { first_name: "a@example.com" });
const named = sync({ ...member, first_name: "  Alix " });
expect("transmet le prénom", named.ok && named.value[0].first_name === "Alix" && mapTeamRows(named.value)[0].firstName === "Alix");
const unnamed = sync(member);
expect("le prénom reste facultatif", unnamed.ok && unnamed.value[0].first_name === null);
expect("sans prénom, le pseudo", teamDisplayName(mapTeamRows([member])[0]) === "Com_Multi");
expect("la démo a des prénoms", SEED_TEAM.every((item) => item.firstName.length > 0));

const both = sync(member, second);
expect("accepte une personne dans deux salles", both.ok && both.value.length === 2);
const mapped = mapTeamRows(both.ok ? both.value : []);
const places = assignTeamSlots(mapped);
expect("deux postes distincts", places.size === 2 && new Set([...places.values()].map((slot) => slot.room)).size === 2);
expect("une tâche par projet", new Set(mapped.map((item) => item.currentWork)).size === 2);
expect("les champs privés sont écartés", !("slack_user_id" in (mapTeamRows([{ ...member, slack_user_id: "U0" }])[0] ?? {})));

const demo = assignTeamSlots(SEED_TEAM);
expect("toute la démo a un poste", demo.size === SEED_TEAM.length);
expect("la démo n'a aucun skin", SEED_TEAM.every((item) => item.skinUrl === null));
expect("clés de démo uniques", new Set(SEED_TEAM.map(teamMemberKey)).size === SEED_TEAM.length);

const count = (pool: string) => TEAM_SLOTS.filter((slot) => slot.pool === pool).length;
expect("capacités", count("palajava") === 6 && count("paladium-bedrock") === 4 && count("ng-bedrock") === 2 && count("recube") === 2);

/* Geometry: nothing overlaps, everything stays in its room. */
const overlap = (a: Aabb, b: Aabb) =>
  Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 0.001 && Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 0.001;
const boxes = TEAM_SLOTS.flatMap((slot) => [teamDeskBox(slot), teamChairBox(slot)].map((box) => ({ slot, box })));
const solid = [...WALL_BOXES, ...FURNITURE.filter(onFloor).map(footprint)];
for (const [i, { slot, box }] of boxes.entries()) {
  for (const other of solid) expect(`${box.id} touche ${other.id}`, !overlap(box, other));
  for (const next of boxes.slice(i + 1)) if (next.slot !== slot) expect(`${box.id} touche ${next.box.id}`, !overlap(box, next.box));
  const room = ZONE_BOUNDS[slot.room];
  expect(`${box.id} hors de sa salle`, box.minX >= room.minX - 0.31 && box.maxX <= room.maxX + 0.31 && box.minZ >= room.minZ - 0.31 && box.maxZ <= room.maxZ + 0.31);
  for (const door of DOORWAYS) {
    const threshold = { id: door.id, minX: door.x - 0.8, maxX: door.x + 0.8, minZ: door.z - 0.8, maxZ: door.z + 0.8 };
    expect(`${box.id} devant la porte ${door.id}`, !overlap(box, threshold));
  }
}
/* Project rooms: every desk faces its lead, who sits in front and looks back at it. */
for (const [pool, id] of [["palajava", "palajava-01"], ["paladium-bedrock", "bedrock-pb-01"], ["ng-bedrock", "bedrock-ng-01"]]) {
  const lead = DESKS.find((item) => item.id === id)!;
  const team = TEAM_SLOTS.filter((item) => item.pool === pool);
  expect(`${pool} : chef devant et face à son équipe`, team.every((item) => item.z < lead.z) && lead.seatZ > lead.z);
  const mean = team.reduce((sum, item) => sum + item.x, 0) / team.length;
  expect(`${pool} : équipe centrée sur son chef`, Math.abs(mean - lead.x) < 0.01);
}
for (const slot of TEAM_SLOTS.filter((item) => item.room === "bedrock")) {
  expect(`${slot.id} du bon côté`, slot.pool === "ng-bedrock" ? slot.x > 9 : slot.x < 9);
}

/* Every desk occupied: agents and the walk mode still get everywhere. */
setExtraObstacles(TEAM_SLOTS.map(teamDeskBox), TEAM_SLOTS.map(teamChairBox));
const grid = getNavGrid();
const targets = [
  ...DESKS.map((slot) => ({ id: slot.id, x: slot.seatX, z: slot.seatZ })),
  ...DESKS.filter((slot) => ["palajava", "bedrock", "recube"].includes(slot.room)).map((slot) => ({ id: `beside ${slot.id}`, ...besideSeat(slot) })),
  ...Object.values(BREAK_SPOTS).flat(),
  ...WAIT_SLOTS,
];
for (const target of targets) {
  const path = findPath(SPEAK_SLOT.x, SPEAK_SLOT.z, target.x, target.z, grid);
  const end = path[path.length - 1];
  expect(`pas de chemin vers ${target.id}`, Boolean(end) && Math.hypot(end.x - target.x, end.z - target.z) < 0.6);
}

const step = 0.1;
const walls = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES, ...getExtraSolids()];
const free = (x: number, z: number) => pointWalkableBase(x, z) && !walls.some((box) => pointInAabb(x, z, box, 0.28));
const seen = new Set<string>();
const queue: Array<[number, number]> = [[90, 40]];
while (queue.length > 0) {
  const [i, j] = queue.pop()!;
  const key = `${i},${j}`;
  if (seen.has(key) || !free(i * step, j * step)) continue;
  seen.add(key);
  queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
}
for (const id of ["palajava", "recube", "bedrock"]) {
  const door = DOORWAYS.find((item) => item.id === id)!;
  expect(`la balade n'entre pas dans ${id}`, seen.has(`${Math.round(door.x / step)},${Math.round((door.z - 0.7) / step)}`));
}

console.log(JSON.stringify({ checks, slots: TEAM_SLOTS.length, failures }, null, 2));
if (failures.length > 0) process.exit(1);
