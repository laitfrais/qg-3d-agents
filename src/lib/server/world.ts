import { lookFor } from "@/lib/avatar-looks";
import { safeAvatarUrl } from "@/lib/ingest-validate";
import { SEED_WORLD } from "@/lib/seed-world";
import { normalizeStatus } from "@/lib/status";
import type {
  ActivityEvent,
  AgentRecord,
  AgentStateRecord,
  ChatMessage,
  ValidationItem,
  ZoneId,
} from "@/lib/types";
import { getServiceClient, resolveWorldId, staleHours, supabaseConfigured } from "@/lib/server/supabase";

export type WorldSnapshot = {
  demo: boolean;
  staleHours: number;
  agents: AgentRecord[];
  states: AgentStateRecord[];
  messages: ChatMessage[];
  events: ActivityEvent[];
  validations: ValidationItem[];
  liveData: Record<string, Record<string, unknown>>;
};

const ZONES = new Set<string>(SEED_WORLD.agents.map((agent) => agent.zoneId));

function asZone(value: string, fallback: ZoneId): ZoneId {
  return ZONES.has(value) ? (value as ZoneId) : fallback;
}

export async function loadWorldSnapshot(): Promise<WorldSnapshot | { error: string }> {
  if (!supabaseConfigured()) {
    return {
      demo: true,
      staleHours: staleHours(),
      agents: SEED_WORLD.agents,
      states: SEED_WORLD.states,
      messages: SEED_WORLD.messages,
      events: [],
      validations: [],
      liveData: SEED_WORLD.liveData,
    };
  }

  const supabase = getServiceClient();
  if (!supabase) return { error: "supabase_indisponible" };
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return { error: "monde_introuvable" };

  const [agentsRes, statesRes, messagesRes, eventsRes, validationsRes, liveRes] = await Promise.all([
    supabase.from("agents").select("id, external_id, provider, name, role_label, short_role, avatar_url, zone_id, desk_slot").eq("world_id", worldId).eq("active", true),
    supabase.from("agent_state").select("*").eq("world_id", worldId),
    supabase.from("agent_messages").select("*").eq("world_id", worldId).order("created_at", { ascending: true }).limit(400),
    supabase.from("events").select("id, agent_id, kind, payload, occurred_at").eq("world_id", worldId).order("occurred_at", { ascending: false }).limit(40),
    supabase.from("agent_validations").select("id, agent_id, summary, link, created_at").eq("world_id", worldId).eq("status", "pending").order("created_at", { ascending: false }),
    supabase.from("live_data").select("key, payload").eq("world_id", worldId),
  ]);

  if (agentsRes.error || statesRes.error) return { error: "lecture_impossible" };

  const seedByExternal = new Map(SEED_WORLD.agents.map((agent) => [agent.externalId, agent]));
  const agents: AgentRecord[] = (agentsRes.data ?? []).map((row) => {
    const externalId = String(row.external_id ?? row.id);
    const seed = seedByExternal.get(externalId);
    return {
      id: String(row.id),
      externalId,
      provider: String(row.provider ?? "grok-bot"),
      name: String(row.name ?? seed?.name ?? "Agent"),
      roleLabel: String(row.role_label ?? seed?.roleLabel ?? ""),
      shortRole: String(row.short_role ?? seed?.shortRole ?? ""),
      avatarUrl: safeAvatarUrl(row.avatar_url),
      zoneId: asZone(String(row.zone_id ?? ""), seed?.zoneId ?? "direction"),
      deskSlot: String(row.desk_slot ?? seed?.deskSlot ?? ""),
      look: seed?.look ?? lookFor(externalId),
    };
  });

  const states: AgentStateRecord[] = (statesRes.data ?? []).map((row) => ({
    agentId: String(row.agent_id),
    status: normalizeStatus(String(row.status ?? "offline")),
    needsInput: Boolean(row.needs_input),
    summary: String(row.summary ?? ""),
    reason: String(row.reason ?? ""),
    source: String(row.source ?? ""),
    link: typeof row.link === "string" ? row.link : null,
    observedAt: String(row.observed_at ?? new Date().toISOString()),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    seenAt: row.seen_at ? String(row.seen_at) : null,
  }));

  const messages: ChatMessage[] = (messagesRes.data ?? []).map((row) => ({
    id: String(row.id),
    agentId: String(row.agent_id),
    role: row.role === "user" ? "user" : "assistant",
    content: String(row.content ?? ""),
    source: String(row.source ?? ""),
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
  }));

  const events: ActivityEvent[] = (eventsRes.data ?? []).map((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      agentId: row.agent_id ? String(row.agent_id) : null,
      kind: String(row.kind ?? ""),
      summary: String(payload.summary ?? ""),
      status: String(payload.status ?? ""),
      link: typeof payload.link === "string" ? payload.link : null,
      occurredAt: String(row.occurred_at ?? ""),
    };
  });

  const validations: ValidationItem[] = (validationsRes.data ?? []).map((row) => ({
    id: String(row.id),
    agentId: String(row.agent_id),
    summary: String(row.summary ?? ""),
    link: typeof row.link === "string" ? row.link : null,
    createdAt: String(row.created_at ?? ""),
  }));

  const liveData: Record<string, Record<string, unknown>> = {};
  for (const row of liveRes.data ?? []) {
    liveData[String(row.key)] = (row.payload ?? {}) as Record<string, unknown>;
  }

  return {
    demo: false,
    staleHours: staleHours(),
    agents,
    states,
    messages,
    events,
    validations,
    liveData,
  };
}
