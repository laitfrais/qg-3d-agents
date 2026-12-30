import { readFile } from "node:fs/promises";
import { mapTeamRows } from "@/lib/team";
import type { TeamMember } from "@/lib/types";

/** Local preview only: ignored on a published app (same markers as cursor/identity.ts). */
export function teamFixturePath(): string | null {
  if (process.env.CURSOR_APP_ID?.trim() || process.env.VERCEL?.trim()) return null;
  return process.env.QG_TEAM_FIXTURE_PATH?.trim() || null;
}

/** `null` without a fixture; accepts an array or `{ members: [...] }`. */
export async function readTeamFixture(): Promise<TeamMember[] | null> {
  const path = teamFixturePath();
  if (!path) return null;
  try {
    const data = JSON.parse(await readFile(/*turbopackIgnore: true*/ path, "utf8")) as unknown;
    return mapTeamRows(Array.isArray(data) ? data : (data as { members?: unknown }).members);
  } catch (error) {
    console.warn("QG_TEAM_FIXTURE_PATH illisible :", error instanceof Error ? error.message : error);
    return [];
  }
}
