"use client";

import { refreshThreads } from "./chat-store";
import type { InboxItem } from "./inbox";
import { useQgStore } from "./store";
import { normalizeStatus } from "./status";
import type { ActivityEvent, AgentRecord, AgentStateRecord, ChatMessage, LeoMessage, TeamMember, ValidationItem } from "./types";

type WorldPayload = {
  demo: boolean;
  staleHours: number;
  agents: AgentRecord[];
  states: AgentStateRecord[];
  replies?: Record<string, string>;
  messages: ChatMessage[];
  events: ActivityEvent[];
  validations: ValidationItem[];
  leoMessages: LeoMessage[];
  inbox: InboxItem[];
  liveData: Record<string, Record<string, unknown>>;
  teamMembers?: TeamMember[];
  error?: string;
};

function mapState(row: Record<string, unknown>): AgentStateRecord {
  return {
    agentId: String(row.agent_id ?? row.agentId ?? ""),
    status: normalizeStatus(String(row.status ?? "offline")),
    needsInput: Boolean(row.needs_input ?? row.needsInput),
    summary: String(row.summary ?? ""),
    reason: String(row.reason ?? ""),
    source: String(row.source ?? ""),
    link: typeof row.link === "string" ? row.link : null,
    question: typeof row.question === "string" && row.question.trim() ? row.question : null,
    observedAt: String(row.observed_at ?? row.observedAt ?? new Date().toISOString()),
    expiresAt: row.expires_at ? String(row.expires_at) : row.expiresAt ? String(row.expiresAt) : null,
    seenAt: row.seen_at ? String(row.seen_at) : row.seenAt ? String(row.seenAt) : null,
  };
}

function mapMessage(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id ?? crypto.randomUUID()),
    agentId: String(row.agent_id ?? row.agentId ?? ""),
    role: row.role === "user" ? "user" : "assistant",
    content: String(row.content ?? ""),
    source: String(row.source ?? ""),
    attachments: Array.isArray(row.attachments) ? (row.attachments as ChatMessage["attachments"]) : [],
    createdAt: String(row.created_at ?? row.createdAt ?? new Date().toISOString()),
  };
}

export async function loadWorld(): Promise<void> {
  const store = useQgStore.getState();
  try {
    const response = await fetch("/api/world", { cache: "no-store" });
    const data = (await response.json()) as WorldPayload;
    if (!response.ok || data.error) {
      // A refresh that fails must not empty a queue that was already on screen.
      if (!store.remote) store.setLoadError(data.error || "lecture_impossible");
      return;
    }
    store.applyWorld(data);
  } catch {
    if (!store.remote) store.setLoadError("lecture_impossible");
  }
}

export function startRealtime(): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let pollTimer: number | null = null;

  const schedulePoll = (delay: number) => {
    if (pollTimer) window.clearTimeout(pollTimer);
    pollTimer = window.setTimeout(async () => {
      if (stopped) return;
      if (!useQgStore.getState().demoMode) await loadWorld();
      schedulePoll(useQgStore.getState().demoMode ? 30_000 : 8_000);
    }, delay);
  };

  const connect = () => {
    if (stopped || source || useQgStore.getState().demoMode) return;
    source = new EventSource("/api/stream");
    source.addEventListener("state", (event) => {
      const row = JSON.parse((event as MessageEvent).data) as Record<string, unknown>;
      // A partial row would look offline and drop a question. Reload instead.
      if (typeof row.status !== "string" || !row.status) {
        void loadWorld();
        return;
      }
      const mapped = mapState(row);
      if (mapped.agentId) useQgStore.getState().applyRemoteState(mapped);
    });
    source.addEventListener("message", (event) => {
      const row = JSON.parse((event as MessageEvent).data) as Record<string, unknown>;
      const mapped = mapMessage(row);
      if (mapped.agentId) useQgStore.getState().ingestMessage(mapped);
      refreshThreads();
    });
    source.addEventListener("chat", () => refreshThreads());
    source.addEventListener("refresh", () => {
      void loadWorld();
      refreshThreads();
    });
    source.onerror = () => {
      source?.close();
      source = null;
      if (!stopped) {
        window.setTimeout(() => {
          if (!stopped && !source && !useQgStore.getState().demoMode) void loadWorld().then(() => connect());
        }, 2_000);
      }
    };
  };

  void loadWorld().then(() => connect());

  schedulePoll(8_000);

  const onVis = () => {
    if (document.visibilityState === "visible") void loadWorld();
  };
  document.addEventListener("visibilitychange", onVis);

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVis);
    if (pollTimer) window.clearTimeout(pollTimer);
    source?.close();
  };
}
