"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useQgStore } from "./store";
import type { AgentStateRecord, ChatMessage } from "./types";
import { normalizeStatus } from "./status";

let client: SupabaseClient | null = null;

function configured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

function getClient() {
  if (!configured()) return null;
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL as string,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    );
  }
  return client;
}

function mapState(row: Record<string, unknown>): AgentStateRecord {
  return {
    agentId: String(row.agent_id ?? ""),
    status: normalizeStatus(String(row.status ?? "waiting_work")),
    needsInput: Boolean(row.needs_input),
    summary: String(row.summary ?? ""),
    reason: String(row.reason ?? ""),
    source: String(row.source ?? ""),
    observedAt: String(row.observed_at ?? new Date().toISOString()),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    seenAt: row.seen_at ? String(row.seen_at) : null,
  };
}

function mapMessage(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id ?? crypto.randomUUID()),
    agentId: String(row.agent_id ?? ""),
    role: row.role === "user" ? "user" : "assistant",
    content: String(row.content ?? ""),
    source: String(row.source ?? ""),
    attachments: Array.isArray(row.attachments) ? (row.attachments as ChatMessage["attachments"]) : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

async function pollWorld(replaySignals: boolean) {
  const supabase = getClient();
  const worldId = process.env.NEXT_PUBLIC_WORLD_ID;
  if (!supabase || !worldId) return;
  const store = useQgStore.getState();
  const [{ data: states }, { data: messages }] = await Promise.all([
    supabase.from("agent_state").select("*").eq("world_id", worldId),
    supabase
      .from("agent_messages")
      .select("*")
      .eq("world_id", worldId)
      .order("created_at", { ascending: true })
      .limit(400),
  ]);
  for (const row of states ?? []) {
    const mapped = mapState(row as Record<string, unknown>);
    const local = store.agents.find((agent) => agent.externalId === mapped.agentId || agent.id === mapped.agentId);
    if (!local) continue;
    store.applyRemoteState({ ...mapped, agentId: local.id });
  }
  for (const row of messages ?? []) {
    const mapped = mapMessage(row as Record<string, unknown>);
    const local = store.agents.find((agent) => agent.id === mapped.agentId || agent.externalId === mapped.agentId);
    if (!local) continue;
    store.ingestMessage({ ...mapped, agentId: local.id }, replaySignals);
  }
}

export function startRealtime(): () => void {
  if (!configured()) return () => undefined;
  const supabase = getClient();
  const worldId = process.env.NEXT_PUBLIC_WORLD_ID;
  if (!supabase || !worldId) return () => undefined;

  let stopped = false;
  let delay = 5000;
  let pollMs = 10_000;
  let channelsOk = false;
  const fastUntil = 0;
  let channel: RealtimeChannel | null = null;
  let pollTimer: number | null = null;
  let retryTimer: number | null = null;

  const schedulePoll = () => {
    if (pollTimer) window.clearTimeout(pollTimer);
    const wait = Date.now() < fastUntil ? 10_000 : pollMs;
    pollTimer = window.setTimeout(async () => {
      if (stopped) return;
      await pollWorld(false);
      schedulePoll();
    }, wait);
  };

  const subscribe = () => {
    channel = supabase
      .channel(`qg-${worldId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "agent_state", filter: `world_id=eq.${worldId}` },
        (payload) => {
          const mapped = mapState((payload.new ?? {}) as Record<string, unknown>);
          const local = useQgStore.getState().agents.find((agent) => agent.id === mapped.agentId);
          if (local) useQgStore.getState().applyRemoteState({ ...mapped, agentId: local.id });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "agent_messages", filter: `world_id=eq.${worldId}` },
        (payload) => {
          const mapped = mapMessage((payload.new ?? {}) as Record<string, unknown>);
          const local = useQgStore.getState().agents.find((agent) => agent.id === mapped.agentId);
          if (local) useQgStore.getState().ingestMessage({ ...mapped, agentId: local.id }, false);
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channelsOk = true;
          pollMs = 30_000;
          delay = 5000;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          channelsOk = false;
          pollMs = 10_000;
          retryTimer = window.setTimeout(() => {
            if (channel) void supabase.removeChannel(channel);
            delay = Math.min(60_000, delay * 2);
            subscribe();
          }, delay);
        }
      });
  };

  void pollWorld(false);
  subscribe();
  schedulePoll();

  const onVis = () => {
    if (document.visibilityState === "visible") void pollWorld(false);
  };
  document.addEventListener("visibilitychange", onVis);

  const liveTimer = window.setInterval(async () => {
    const { data } = await supabase.from("live_data").select("key,payload").eq("world_id", worldId);
    if (!data) return;
    const liveData = { ...useQgStore.getState().liveData };
    for (const row of data) {
      liveData[String(row.key)] = (row.payload ?? {}) as Record<string, unknown>;
    }
    useQgStore.setState({ liveData });
  }, 60_000);

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVis);
    if (pollTimer) window.clearTimeout(pollTimer);
    if (retryTimer) window.clearTimeout(retryTimer);
    window.clearInterval(liveTimer);
    if (channel) void supabase.removeChannel(channel);
    void channelsOk;
  };
}
