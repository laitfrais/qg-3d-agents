import { lookFor } from "@/lib/avatar-looks";
import { GROK_BOT_ID } from "@/lib/ids";
import { mapInboxRow, type InboxItem } from "@/lib/inbox";
import { SEED_INBOX } from "@/lib/seed-inbox";
import { safeAvatarUrl } from "@/lib/ingest-validate";
import { SEED_LEO_MESSAGES, SEED_VALIDATIONS } from "@/lib/seed-office";
import { SEED_TEAM } from "@/lib/seed-team";
import { SEED_WORLD } from "@/lib/seed-world";
import { loadReplies } from "@/lib/server/replies";
import { readTeamFixture } from "@/lib/server/team-fixture";
import { mapTeamRows } from "@/lib/team";
import { normalizeStatus } from "@/lib/status";
import { ZONE_IDS } from "@/lib/types";
import type {
  ActivityEvent,
  AgentRecord,
  AgentStateRecord,
  ChatMessage,
  LeoMessage,
  TeamMember,
  ValidationItem,
  ZoneId,
} from "@/lib/types";
import { getServiceClient, resolveWorldId, staleHours, supabaseConfigured } from "@/lib/server/supabase";

export type WorldSnapshot = {
  demo: boolean;
  staleHours: number;
  agents: AgentRecord[];
  states: AgentStateRecord[];
  /** Agent id to Léo's latest reply that answers the open question. */
  replies?: Record<string, string>;
  /** Agent id to Léo's latest chat reply. Older pending files no longer queue the agent. */
  queueReplies?: Record<string, string>;
  messages: ChatMessage[];
  events: ActivityEvent[];
  validations: ValidationItem[];
  leoMessages: LeoMessage[];
  inbox: InboxItem[];
  liveData: Record<string, Record<string, unknown>>;
  teamMembers?: TeamMember[];
};

const ZONES = new Set<string>(ZONE_IDS);

function asZone(value: string, fallback: ZoneId): ZoneId {
  return ZONES.has(value) ? (value as ZoneId) : fallback;
}

function mapValidation(row: Record<string, unknown>): ValidationItem {
  const kind = String(row.kind ?? "autre");
  const status = String(row.status ?? "pending");
  return {
    id: String(row.id),
    agentId: String(row.agent_id ?? row.agentId ?? ""),
    title: String(row.title ?? row.summary ?? "Dossier"),
    summary: String(row.summary ?? ""),
    link: typeof row.link === "string" ? row.link : null,
    kind: kind === "mail" || kind === "facture" || kind === "document" ? kind : "autre",
    status:
      status === "approved" || status === "rejected" || status === "changes_requested" ? status : "pending",
    leoComment: String(row.leo_comment ?? row.leoComment ?? ""),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    decidedAt: row.decided_at ? String(row.decided_at) : row.decidedAt ? String(row.decidedAt) : null,
  };
}

function mapLeoMessage(row: Record<string, unknown>): LeoMessage {
  const kind = String(row.kind ?? "chat");
  return {
    id: String(row.id),
    targetAgentId: row.target_agent_id ? String(row.target_agent_id) : row.targetAgentId ? String(row.targetAgentId) : null,
    target: typeof row.target === "string" ? row.target : null,
    kind:
      kind === "answer" || kind === "validation_decision" || kind === "instruction" || kind === "grok_reply"
        ? kind
        : "chat",
    relatedId: row.related_id ? String(row.related_id) : row.relatedId ? String(row.relatedId) : null,
    body: String(row.body ?? ""),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    deliveredAt: row.delivered_at ? String(row.delivered_at) : row.deliveredAt ? String(row.deliveredAt) : null,
    imported: row.imported === true,
  };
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
      validations: SEED_VALIDATIONS,
      leoMessages: SEED_LEO_MESSAGES,
      inbox: SEED_INBOX,
      liveData: SEED_WORLD.liveData,
      teamMembers: (await readTeamFixture()) ?? SEED_TEAM,
    };
  }

  const supabase = getServiceClient();
  if (!supabase) return { error: "supabase_indisponible" };
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return { error: "monde_introuvable" };

  const [agentsRes, statesRes, messagesRes, eventsRes, validationsRes, leoRes, liveRes, inboxRes, sendingRes, sentRes, teamRes] = await Promise.all([
    supabase.from("agents").select("id, external_id, provider, name, role_label, short_role, avatar_url, zone_id, desk_slot").eq("world_id", worldId).eq("active", true),
    supabase.from("agent_state").select("*").eq("world_id", worldId),
    supabase.from("agent_messages").select("*").eq("world_id", worldId).order("created_at", { ascending: false }).limit(400),
    supabase.from("events").select("id, agent_id, kind, payload, occurred_at").eq("world_id", worldId).order("occurred_at", { ascending: false }).limit(40),
    supabase.from("validations").select("*").eq("world_id", worldId).order("created_at", { ascending: false }).limit(80),
    supabase.from("leo_messages").select("*").eq("world_id", worldId).order("created_at", { ascending: false }).limit(200),
    supabase.from("live_data").select("key, payload").eq("world_id", worldId),
    supabase.from("inbox_items").select("*").eq("world_id", worldId).neq("status", "answered").order("received_at", { ascending: true }).limit(500),
    // Validées ou en échec : l'agent peut avoir déjà marqué la discussion répondue.
    supabase.from("inbox_items").select("*").eq("world_id", worldId).in("reply_status", ["validated", "approved", "queued", "sending", "failed"]).order("received_at", { ascending: false }).limit(100),
    // Envoyées, en attente d'un retour. En erreur tant que la migration n'est pas appliquée.
    supabase.from("inbox_items").select("*").eq("world_id", worldId).in("reply_status", ["sent", "awaiting_reply", "waiting_reply"]).order("reply_sent_at", { ascending: false }).limit(100),
    supabase.from("team_members").select("handle, first_name, project, room_id, role, skin_url, skin_model, current_work, notion_url, absent, sort_order").eq("world_id", worldId).order("sort_order").order("handle"),
  ]);

  if (agentsRes.error || statesRes.error) return { error: "lecture_impossible" };
  // An empty list would hide every agent whose only reason to queue is a file.
  if (validationsRes.error) return { error: "lecture_impossible" };

  const seedByExternal = new Map(SEED_WORLD.agents.map((agent) => [agent.externalId, agent]));
  const agents: AgentRecord[] = (agentsRes.data ?? [])
    .filter((row) => String(row.external_id ?? row.id) !== GROK_BOT_ID)
    .map((row) => {
      const externalId = String(row.external_id ?? row.id);
      const seed = seedByExternal.get(externalId) ?? seedByExternal.get(String(row.id));
      return {
        id: String(row.id),
        externalId,
        provider: String(row.provider ?? "grok-bot"),
        name: String(row.name ?? seed?.name ?? "Agent"),
        roleLabel: String(row.role_label ?? seed?.roleLabel ?? ""),
        shortRole: String(row.short_role ?? seed?.shortRole ?? ""),
        avatarUrl: safeAvatarUrl(row.avatar_url) ?? seed?.avatarUrl ?? null,
        zoneId: seed?.zoneId ?? asZone(String(row.zone_id ?? ""), "direction"),
        deskSlot: seed?.deskSlot ?? String(row.desk_slot ?? ""),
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
    question: typeof row.question === "string" && row.question.trim() ? row.question : null,
    observedAt: String(row.observed_at ?? new Date().toISOString()),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    seenAt: row.seen_at ? String(row.seen_at) : null,
  }));

  const messages: ChatMessage[] = [...(messagesRes.data ?? [])].reverse().map((row) => ({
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

  const validations: ValidationItem[] = validationsRes.error
    ? []
    : (validationsRes.data ?? []).map((row) => mapValidation(row as Record<string, unknown>));

  const { replies, queueReplies } = await loadReplies(supabase, worldId, states, validations);

  const leoMessages: LeoMessage[] = leoRes.error
    ? []
    : [...(leoRes.data ?? [])].reverse().map((row) => mapLeoMessage(row as Record<string, unknown>));

  // The table may not exist yet (migration not applied): the board is then empty.
  const inboxRows = inboxRes.error
    ? []
    : [...(inboxRes.data ?? []), ...(sendingRes.error ? [] : (sendingRes.data ?? [])), ...(sentRes.error ? [] : (sentRes.data ?? []))];
  const seenInbox = new Set<string>();
  const inbox: InboxItem[] = inboxRows.flatMap((row) => {
    const id = String((row as { id?: unknown }).id ?? "");
    if (!id || seenInbox.has(id)) return [];
    seenInbox.add(id);
    return [mapInboxRow(row as Record<string, unknown>)];
  });

  // Same as the inbox: no table yet means no team.
  const teamMembers: TeamMember[] = (await readTeamFixture()) ?? (teamRes.error ? [] : mapTeamRows(teamRes.data));

  const liveData: Record<string, Record<string, unknown>> = {};
  for (const row of liveRes.data ?? []) {
    liveData[String(row.key)] = (row.payload ?? {}) as Record<string, unknown>;
  }

  return {
    demo: false,
    staleHours: staleHours(),
    agents,
    states,
    replies,
    queueReplies,
    messages,
    events,
    validations,
    leoMessages,
    inbox,
    liveData,
    teamMembers,
  };
}
