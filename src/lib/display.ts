import type { AgentRecord } from "./types";

export function agentDisplayName(agent: Pick<AgentRecord, "name" | "shortRole" | "roleLabel">): string {
  const post = agent.shortRole?.trim() || agent.roleLabel.trim();
  return post ? `${agent.name} · ${post}` : agent.name;
}

/** Local portrait: the first name before « · », accents stripped. */
export function localAvatarPath(name: string): string {
  const first = name.split(" · ")[0] ?? name;
  return `/avatars/${first.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.png`;
}

export function agentInitials(name: string): string {
  // Separators such as "·" are not initials.
  const parts = name.trim().split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part));
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function isStale(observedAt: string | null | undefined, staleHours: number, now = Date.now()): boolean {
  if (!observedAt) return true;
  const at = new Date(observedAt).getTime();
  if (!Number.isFinite(at)) return true;
  return now - at > staleHours * 60 * 60 * 1000;
}
