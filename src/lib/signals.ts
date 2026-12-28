export const SIGNAL_PREFIXES = ["[peer_contact]", "[npc_action]", "[global_meeting]"] as const;

export type PeerContactSignal = {
  kind: "peer_contact";
  from: string;
  to: string[];
  summary: string;
};

export type NpcActionSignal = {
  kind: "npc_action";
  agent: string;
  type: string;
  summary: string;
};

export type GlobalMeetingSignal = {
  kind: "global_meeting";
  reason: string;
};

export type AnimationSignal = PeerContactSignal | NpcActionSignal | GlobalMeetingSignal;

export function isInternalSignal(content: string): boolean {
  const trimmed = content.trim();
  return SIGNAL_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

export function parseSignal(content: string): AnimationSignal | null {
  const trimmed = content.trim();
  if (trimmed.startsWith("[peer_contact]")) {
    const raw = trimmed.slice("[peer_contact]".length).trim();
    try {
      const parsed = JSON.parse(raw) as { from?: string; to?: string[]; summary?: string };
      if (!parsed.from || !Array.isArray(parsed.to) || parsed.to.length === 0) return null;
      return {
        kind: "peer_contact",
        from: parsed.from,
        to: parsed.to,
        summary: parsed.summary ?? "",
      };
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith("[npc_action]")) {
    const raw = trimmed.slice("[npc_action]".length).trim();
    try {
      const parsed = JSON.parse(raw) as { agent?: string; type?: string; summary?: string };
      if (!parsed.agent || !parsed.type) return null;
      return {
        kind: "npc_action",
        agent: parsed.agent,
        type: parsed.type,
        summary: parsed.summary ?? "",
      };
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith("[global_meeting]")) {
    return {
      kind: "global_meeting",
      reason: trimmed.slice("[global_meeting]".length).trim() || "Réunion générale",
    };
  }
  return null;
}

export function signalIsFresh(createdAt: string, now = Date.now()): boolean {
  const age = now - new Date(createdAt).getTime();
  return Number.isFinite(age) && age >= 0 && age <= 60_000;
}
