/* Équipe humaine : libellés, couleurs et lecture tolérante d'une ligne (base, fixture ou démo). */

import { TEAM_HANDLE, TEAM_PROJECTS, TEAM_ROOMS, safeNotionUrl, safeSkinUrl } from "./team-validate";
import type { TeamMember, TeamProject } from "./types";

export const TEAM_PROJECT_LABEL: Record<TeamProject, string> = {
  "paladium-java": "Paladium Java",
  "paladium-bedrock": "Paladium Bedrock",
  "ng-bedrock": "NationsGlory Bedrock",
};

export const TEAM_PROJECT_ACCENT: Record<TeamProject, string> = {
  "paladium-java": "#ff5c00",
  "paladium-bedrock": "#ffb020",
  "ng-bedrock": "#6864ff",
};

export function teamMemberKey(member: Pick<TeamMember, "handle" | "project">): string {
  return `${member.handle}::${member.project}`;
}

export function teamDisplayName(member: Pick<TeamMember, "handle" | "firstName">): string {
  return member.firstName || member.handle;
}

export function teamSkinSrc(member: Pick<TeamMember, "handle" | "skinUrl">): string | null {
  if (!member.skinUrl) return null;
  return `/api/team-skin?${new URLSearchParams({ handle: member.handle, url: member.skinUrl })}`;
}

export function sortTeam(members: TeamMember[]): TeamMember[] {
  return [...members].sort((a, b) => a.sortOrder - b.sortOrder || a.handle.localeCompare(b.handle));
}

/** Ne garde que les champs publics : tout le reste de la ligne est ignoré. */
export function mapTeamRow(value: unknown): TeamMember | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const handle = typeof row.handle === "string" ? row.handle : "";
  const project = TEAM_PROJECTS.find((id) => id === row.project);
  const roomId = TEAM_ROOMS.find((id) => id === (row.room_id ?? row.roomId));
  if (!TEAM_HANDLE.test(handle) || !project || !roomId) return null;
  const order = Number(row.sort_order ?? row.sortOrder ?? 0);
  const firstName = row.first_name ?? row.firstName;
  return {
    handle,
    firstName: typeof firstName === "string" ? firstName.trim().slice(0, 40) : "",
    project,
    roomId,
    role: typeof row.role === "string" ? row.role.slice(0, 60) : "",
    skinUrl: safeSkinUrl(row.skin_url ?? row.skinUrl),
    skinModel: (row.skin_model ?? row.skinModel) === "slim" ? "slim" : "classic",
    currentWork: String(row.current_work ?? row.currentWork ?? "").slice(0, 140),
    notionUrl: safeNotionUrl(row.notion_url ?? row.notionUrl),
    absent: row.absent === true,
    sortOrder: Number.isFinite(order) ? order : 0,
  };
}

export function mapTeamRows(rows: unknown): TeamMember[] {
  if (!Array.isArray(rows)) return [];
  return sortTeam(rows.map(mapTeamRow).filter((member): member is TeamMember => member !== null));
}
