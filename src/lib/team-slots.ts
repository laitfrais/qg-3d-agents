/*
 * Postes compacts de l'équipe humaine, à l'écart des bureaux des agents, des
 * meubles et des portes (vérifié par scripts/test-team.ts).
 */

import type { Aabb } from "./building-plan";
import { teamMemberKey, sortTeam } from "./team";
import type { TeamMember } from "./types";

export type TeamPool = "palajava" | "paladium-bedrock" | "ng-bedrock" | "recube";

export type TeamSlot = {
  id: string;
  pool: TeamPool;
  room: TeamMember["roomId"];
  /** Milieu du bureau. */
  x: number;
  z: number;
  seatX: number;
  seatZ: number;
};

export const TEAM_DESK = { width: 0.95, depth: 0.55, height: 0.64, seat: 0.58, chair: 0.46 } as const;

function slots(pool: TeamPool, room: TeamSlot["room"], spots: Array<[number, number]>): TeamSlot[] {
  // Chaise au nord du bureau : la personne regarde vers la porte, donc vers la caméra.
  return spots.map(([x, z], i) => ({ id: `team-${pool}-${i + 1}`, pool, room, x, z, seatX: x, seatZ: z - TEAM_DESK.seat }));
}

/*
 * Dans chaque salle projet, des rangées alignées tournées vers le chef de projet
 * (bureau devant elles, voir office-plan.ts). L'ordre remplit d'abord la rangée
 * la plus proche de lui, du milieu vers les côtés.
 */
const FRONT = -10.15;
const BACK = -11.55;

export const TEAM_SLOTS: TeamSlot[] = [
  // PalaJava, centré sur Thomas (x = -9).
  ...slots("palajava", "palajava", [[-9, FRONT], [-10.7, FRONT], [-7.3, FRONT], [-9, BACK], [-10.7, BACK], [-7.3, BACK]]),
  // Moitié PalaBE, centrée sur Mathilde (x = 7.2).
  ...slots("paladium-bedrock", "bedrock", [[6.35, FRONT], [8.05, FRONT], [6.35, BACK], [8.05, BACK]]),
  // Moitié NGBE, une file centrée sur Julien (x = 10.8).
  ...slots("ng-bedrock", "bedrock", [[10.8, FRONT], [10.8, BACK]]),
  ...slots("recube", "recube", [[-2.7, -8.4], [2.9, -8.4]]),
];

export function teamPool(member: Pick<TeamMember, "roomId" | "project">): TeamPool {
  if (member.roomId !== "bedrock") return member.roomId;
  return member.project === "ng-bedrock" ? "ng-bedrock" : "paladium-bedrock";
}

/** Poste de chacun, dans l'ordre de la liste. Au-delà de la capacité : pas de poste. */
export function assignTeamSlots(members: TeamMember[]): Map<string, TeamSlot> {
  const used = new Set<string>();
  const result = new Map<string, TeamSlot>();
  for (const member of sortTeam(members)) {
    const pool = teamPool(member);
    const slot = TEAM_SLOTS.find((item) => item.pool === pool && !used.has(item.id));
    if (!slot) continue;
    used.add(slot.id);
    result.set(teamMemberKey(member), slot);
  }
  return result;
}

function box(id: string, x: number, z: number, width: number, depth: number): Aabb {
  return { id, minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

export function teamDeskBox(slot: TeamSlot): Aabb {
  return box(`${slot.id}-desk`, slot.x, slot.z, TEAM_DESK.width, TEAM_DESK.depth);
}

export function teamChairBox(slot: TeamSlot): Aabb {
  return box(`${slot.id}-chair`, slot.seatX, slot.seatZ, TEAM_DESK.chair, TEAM_DESK.chair);
}
