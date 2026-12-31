"use client";

import { create } from "zustand";
import { isAwaitingLeo, laterOf, settleReplied, validationHoldsQueue } from "./awaiting";
import { type Announcement } from "./announce";
import {
  applyInboxAction,
  applyReplyRequest,
  checkReplyRequest,
  REPLY_ERROR_LABEL,
  type InboxAction,
  type InboxItem,
  type ReplyRequest,
  type SnoozeOption,
} from "./inbox";
import { simulateInboxAgent } from "./inbox-demo";
import { SEED_INBOX } from "./seed-inbox";
import { SEED_LEO_MESSAGES, SEED_VALIDATIONS } from "./seed-office";
import { SEED_WORLD } from "./seed-world";
import { setExtraObstacles } from "./nav-grid";
import { assignTeamSlots, teamChairBox, teamDeskBox } from "./team-slots";
import { isInternalSignal } from "./signals";
import { effectiveLiveStatus, normalizeStatus } from "./status";
import {
  initOfficeSim,
  setLiveReader,
  setOfficeAgents,
  setWorldReady,
} from "./office-sim";
import type {
  ActivityEvent,
  AgentRecord,
  AgentStateRecord,
  AgentStatus,
  ChatMessage,
  LeoMessage,
  ScreenRecord,
  TeamMember,
  ValidationItem,
  WorldSeed,
} from "./types";

const READ_KEY = "qg3d-read";

export type CameraMode = "desk" | "openspace" | "command" | "fpv";
type DeskPanel = "reply" | "validations" | "grok" | null;
/** Text being typed, and the revision it was started from. */
export type ReplyEdit = { text: string; baseRevision: number };

type QgState = {
  ready: boolean;
  demoMode: boolean;
  remote: boolean;
  loadError: string | null;
  staleHours: number;
  agents: AgentRecord[];
  states: Record<string, AgentStateRecord>;
  messages: Record<string, ChatMessage[]>;
  events: ActivityEvent[];
  validations: ValidationItem[];
  leoMessages: LeoMessage[];
  inbox: InboxItem[];
  /** The board is always on the desk; elsewhere the HUD pill opens it. */
  inboxOpen: boolean;
  setInboxOpen: (open: boolean) => void;
  actOnInbox: (ids: string[], action: InboxAction, snooze?: SnoozeOption) => Promise<boolean>;
  refreshInbox: () => Promise<boolean>;
  /** Unsaved edits of the proposals, kept while the detail view is closed. */
  replyEdits: Record<string, ReplyEdit>;
  setReplyEdit: (id: string, edit: ReplyEdit | null) => void;
  /** Resolves to null once accepted, else to a message for Léo. */
  requestReply: (id: string, request: ReplyRequest) => Promise<string | null>;
  deskPanel: DeskPanel;
  screens: ScreenRecord[];
  liveData: WorldSeed["liveData"];
  metricHistory: WorldSeed["metricHistory"];
  selectedAgentId: string | null;
  selectedScreenId: string | null;
  teamMembers: TeamMember[];
  /** `handle::project` */
  selectedTeamMemberKey: string | null;
  selectTeamMember: (key: string | null) => void;
  cameraMode: CameraMode;
  qualityLow: boolean;
  paused: boolean;
  selectedValidationId: string | null;
  focusZone: string | null;
  paletteOpen: boolean;
  actionsOpen: boolean;
  demoOpen: boolean;
  unread: Record<string, number>;
  hydrate: () => void;
  selectAgent: (id: string | null) => void;
  selectScreen: (id: string | null) => void;
  setCameraMode: (mode: CameraMode) => void;
  setQualityLow: (low: boolean) => void;
  setPaused: (paused: boolean) => void;
  selectValidation: (id: string | null) => void;
  setFocusZone: (zone: string | null) => void;
  setPaletteOpen: (open: boolean) => void;
  setActionsOpen: (open: boolean) => void;
  setDemoOpen: (open: boolean) => void;
  markRead: (agentId: string) => void;
  applyRemoteState: (state: AgentStateRecord) => void;
  /** Agent id to Léo's latest reply: persisted ones, plus those just sent from this tab. */
  repliedAt: Record<string, string>;
  /** Agent id to Léo's latest chat reply. Older pending files no longer keep the agent in the queue. */
  queueClearedAt: Record<string, string>;
  /** Call once a chat reply is accepted. Records the send time, so older files leave the queue. */
  markReplied: (agentId: string) => void;
  applyWorld: (world: {
    demo: boolean;
    staleHours: number;
    agents: AgentRecord[];
    states: AgentStateRecord[];
    replies?: Record<string, string>;
    queueReplies?: Record<string, string>;
    messages: ChatMessage[];
    events: ActivityEvent[];
    validations: ValidationItem[];
    leoMessages: LeoMessage[];
    inbox: InboxItem[];
    liveData: WorldSeed["liveData"];
    teamMembers?: TeamMember[];
  }) => void;
  setLoadError: (error: string | null) => void;
  ingestMessage: (message: ChatMessage) => void;
  setAgentStatus: (agentId: string, status: AgentStatus, summary?: string) => void;
  sendLocalChat: (agentId: string, content: string) => string;
  simulateReply: (agentId: string, content: string) => void;
  openDesk: (panel: DeskPanel) => void;
  answerSpeaker: (action: "approve" | "reject" | "answer", body: string) => Promise<boolean>;
  decideValidation: (id: string, status: "approved" | "rejected" | "changes_requested", comment: string) => Promise<boolean>;
  sendGrokChat: (body: string) => Promise<string>;
  voiceListening: boolean;
  voiceTranscript: string;
  voiceTargetId: string | null;
  voiceTargetName: string;
  voiceStatus: "idle" | "écoute" | "envoyé" | "transmis";
  voiceLine: string;
  voiceEvents: ActivityEvent[];
  spokenKeys: Record<string, string>;
  voicePrimed: boolean;
  voiceWorldPrimed: boolean;
  setVoiceLive: (listening: boolean, transcript: string) => void;
  sendVoice: (transcript: string) => Promise<void>;
  markVoiceSpoken: (key: string, value: string) => void;
  /** Latest announcements said in short, newest first: each can be heard in full. */
  shortened: Announcement[];
  walkNearbyId: string | null;
  setWalkNearby: (id: string | null) => void;
};

function loadReads(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function saveReads(reads: Record<string, string>) {
  localStorage.setItem(READ_KEY, JSON.stringify(reads));
}

/** Occupied team desks become real obstacles. */
function placeTeamDesks(members: TeamMember[]) {
  const used = [...assignTeamSlots(members).values()].sort((a, b) => a.id.localeCompare(b.id));
  setExtraObstacles(used.map(teamDeskBox), used.map(teamChairBox));
}

/** Null when the server did not record it. */
async function postToLeoApi(path: string, payload: unknown): Promise<{ id?: string } | null> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return null;
    return (await response.json().catch(() => ({}))) as { id?: string };
  } catch {
    return null;
  }
}

function countUnread(messages: ChatMessage[], lastRead: string | undefined): number {
  return messages.filter((message) => {
    if (message.role !== "assistant") return false;
    if (isInternalSignal(message.content)) return false;
    if (!lastRead) return true;
    return message.createdAt > lastRead;
  }).length;
}

function groupMessages(messages: ChatMessage[]): Record<string, ChatMessage[]> {
  const grouped: Record<string, ChatMessage[]> = {};
  for (const message of messages) {
    if (isInternalSignal(message.content)) continue;
    grouped[message.agentId] ??= [];
    grouped[message.agentId].push(message);
  }
  return grouped;
}

export const useQgStore = create<QgState>((set, get) => ({
  ready: false,
  demoMode: true,
  remote: false,
  loadError: null,
  staleHours: 4,
  agents: SEED_WORLD.agents,
  states: Object.fromEntries(SEED_WORLD.states.map((state) => [state.agentId, state])),
  messages: groupMessages(SEED_WORLD.messages),
  events: [],
  validations: SEED_VALIDATIONS,
  leoMessages: SEED_LEO_MESSAGES,
  inbox: SEED_INBOX,
  inboxOpen: false,
  setInboxOpen: (open) => set({ inboxOpen: open }),

  actOnInbox: async (ids, action, snooze) => {
    const before = get().inbox;
    set({ inbox: before.map((item) => (ids.includes(item.id) ? applyInboxAction(item, action, snooze) : item)) });
    if (get().demoMode) return true;
    try {
      const responses = await Promise.all(
        ids.map((id) =>
          fetch("/api/leo/inbox", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id, action, snooze }),
          }),
        ),
      );
      if (responses.every((response) => response.ok)) return true;
    } catch {
      // Handled below, like a refused write.
    }
    // Never hide a person the server did not record: restore those rows.
    set({ inbox: get().inbox.map((item) => (ids.includes(item.id) ? (before.find((old) => old.id === item.id) ?? item) : item)) });
    return false;
  },

  refreshInbox: async () => {
    try {
      const response = await fetch("/api/leo/inbox-refresh", { method: "POST" });
      return response.ok;
    } catch {
      return false;
    }
  },

  replyEdits: {},
  setReplyEdit: (id, edit) => {
    const replyEdits = { ...get().replyEdits };
    if (edit) replyEdits[id] = edit;
    else delete replyEdits[id];
    set({ replyEdits });
  },

  requestReply: async (id, request) => {
    const item = get().inbox.find((entry) => entry.id === id);
    if (!item) return REPLY_ERROR_LABEL.plus_en_attente;
    const blocked = checkReplyRequest(item, request, Date.now());
    if (blocked) return REPLY_ERROR_LABEL[blocked];
    const update = (change: (entry: InboxItem) => InboxItem) =>
      set({ inbox: get().inbox.map((entry) => (entry.id === id ? change(entry) : entry)) });
    if (!get().demoMode) {
      try {
        const response = await fetch("/api/leo/inbox-reply", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id, ...request }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as { error?: string } | null;
          return REPLY_ERROR_LABEL[data?.error as keyof typeof REPLY_ERROR_LABEL] ?? "Demande non enregistrée, réessaie.";
        }
      } catch {
        return "Demande non enregistrée, réessaie.";
      }
    }
    update((entry) => applyReplyRequest(entry, request, Date.now()));
    get().setReplyEdit(id, null);
    if (get().demoMode) simulateInboxAgent(request, update);
    return null;
  },

  deskPanel: null,
  screens: SEED_WORLD.screens,
  liveData: SEED_WORLD.liveData,
  metricHistory: SEED_WORLD.metricHistory,
  selectedAgentId: null,
  selectedScreenId: null,
  teamMembers: [],
  selectedTeamMemberKey: null,
  selectTeamMember: (key) =>
    set(key ? { selectedTeamMemberKey: key, selectedAgentId: null, selectedScreenId: null } : { selectedTeamMemberKey: null }),
  cameraMode: "desk",
  qualityLow: false,
  paused: false,
  selectedValidationId: null,
  focusZone: "leo",
  paletteOpen: false,
  actionsOpen: false,
  demoOpen: false,
  unread: {},
  voiceListening: false,
  voiceTranscript: "",
  voiceTargetId: null,
  voiceTargetName: "Grok Bot",
  voiceStatus: "idle",
  voiceLine: "",
  voiceEvents: [],
  spokenKeys: {},
  voicePrimed: false,
  voiceWorldPrimed: false,
  walkNearbyId: null,

  hydrate: () => {
    initOfficeSim();
    setLiveReader((id) => {
      const state = get().states[id];
      return {
        status: state?.status ?? "waiting_work",
        observedAt: state?.observedAt ?? new Date().toISOString(),
        needsInput: Boolean(
          state &&
            (state.needsInput || state.status === "needs_input" || state.question) &&
            isAwaitingLeo(id, state, [], undefined, get().repliedAt[id]),
        ),
        question:
          state && isAwaitingLeo(id, state, [], undefined, get().repliedAt[id]) ? (state.question ?? null) : null,
        pendingValidations: get()
          .validations.filter((item) => item.agentId === id && validationHoldsQueue(item, get().queueClearedAt[id]))
          .map((item) => item.id),
      };
    });
    setWorldReady(() => get().voiceWorldPrimed || Boolean(get().loadError));
    const reads = loadReads();
    const unread: Record<string, number> = {};
    const grouped = get().messages;
    for (const agent of get().agents) {
      unread[agent.id] = countUnread(grouped[agent.id] ?? [], reads[agent.id]);
    }
    const spokenKeys: Record<string, string> = {};
    for (const agent of get().agents) {
      if (isAwaitingLeo(agent.id, get().states[agent.id], get().validations, get().queueClearedAt[agent.id], get().repliedAt[agent.id])) {
        spokenKeys[`arrival:${agent.id}`] = "seen";
      }
    }
    setOfficeAgents(get().agents);
    set({ ready: true, unread, spokenKeys, voicePrimed: true });
  },

  applyWorld: (world) => {
    const reads = loadReads();
    const grouped = groupMessages(world.messages);
    const unread: Record<string, number> = {};
    for (const agent of world.agents) {
      unread[agent.id] = countUnread(grouped[agent.id] ?? [], reads[agent.id]);
    }
    const repliedAt = { ...get().repliedAt };
    for (const [agentId, at] of Object.entries(world.replies ?? {})) repliedAt[agentId] = laterOf(repliedAt[agentId], at)!;
    const queueClearedAt = { ...get().queueClearedAt };
    for (const [agentId, at] of Object.entries(world.queueReplies ?? {})) queueClearedAt[agentId] = laterOf(queueClearedAt[agentId], at)!;
    const states = world.states.map((state) => settleReplied(state, repliedAt[state.agentId]));
    const spokenKeys = { ...get().spokenKeys };
    if (!get().voiceWorldPrimed) {
      const byId = Object.fromEntries(states.map((state) => [state.agentId, state]));
      for (const agent of world.agents) {
        if (isAwaitingLeo(agent.id, byId[agent.id], world.validations, queueClearedAt[agent.id], repliedAt[agent.id])) {
          spokenKeys[`arrival:${agent.id}`] = "seen";
        }
      }
    }
    const teamMembers = world.teamMembers ?? [];
    placeTeamDesks(teamMembers);
    set({
      teamMembers,
      demoMode: world.demo,
      spokenKeys,
      voicePrimed: true,
      voiceWorldPrimed: true,
      remote: !world.demo,
      loadError: world.demo ? null : world.agents.length === 0 ? "aucun_agent" : null,
      staleHours: world.staleHours,
      agents: world.agents.length > 0 ? world.agents : get().agents,
      repliedAt,
      queueClearedAt,
      states: Object.fromEntries(states.map((state) => [state.agentId, state])),
      messages: grouped,
      events: world.events,
      validations: world.validations,
      leoMessages: world.demo ? get().leoMessages : world.leoMessages,
      // Demo actions live in this tab only: a reload must not undo them.
      inbox: world.demo ? get().inbox : (world.inbox ?? []),
      liveData: world.demo ? world.liveData : world.liveData,
      metricHistory: world.demo ? SEED_WORLD.metricHistory : {},
      unread,
      voiceEvents: get().voiceEvents.map((event) => {
        const delivered = world.leoMessages.some(
          (message) => message.id === event.link && Boolean(message.deliveredAt),
        );
        if (!delivered || event.status === "transmis") return event;
        return { ...event, status: "transmis", summary: event.summary.replace("envoyé", "transmis") };
      }),
      voiceStatus:
        get().voiceStatus === "envoyé" &&
        world.leoMessages.some((message) => message.id === get().voiceEvents[0]?.link && message.deliveredAt)
          ? "transmis"
          : get().voiceStatus,
    });
    setOfficeAgents(get().agents);
  },

  setLoadError: (error) => {
    if (!error) {
      set({ loadError: null });
      return;
    }
    placeTeamDesks([]);
    set({
      teamMembers: [],
      selectedTeamMemberKey: null,
      loadError: error,
      demoMode: false,
      remote: true,
      states: {},
      messages: {},
      events: [],
      validations: [],
      leoMessages: [],
      shortened: [],
      inbox: [],
      liveData: {},
      metricHistory: {},
    });
  },

  selectAgent: (id) => {
    set({ selectedAgentId: id, selectedScreenId: null, selectedTeamMemberKey: null });
    if (id) get().markRead(id);
  },
  selectScreen: (id) => set({ selectedScreenId: id }),
  setCameraMode: (mode) => set({ cameraMode: mode }),
  setQualityLow: (low) => set({ qualityLow: low }),
  setPaused: (paused) => set({ paused }),
  selectValidation: (id) => set({ selectedValidationId: id }),
  setFocusZone: (zone) => set({ focusZone: zone, selectedTeamMemberKey: null }),
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  setActionsOpen: (open) => set({ actionsOpen: open }),
  setDemoOpen: (open) => set({ demoOpen: open }),

  markRead: (agentId) => {
    const reads = loadReads();
    reads[agentId] = new Date().toISOString();
    saveReads(reads);
    set({ unread: { ...get().unread, [agentId]: 0 } });
  },

  applyRemoteState: (state) => {
    set({ states: { ...get().states, [state.agentId]: settleReplied(state, get().repliedAt[state.agentId]) } });
  },

  repliedAt: {},
  queueClearedAt: {},
  markReplied: (agentId) => {
    const at = new Date().toISOString();
    const repliedAt = { ...get().repliedAt, [agentId]: laterOf(get().repliedAt[agentId], at)! };
    const queueClearedAt = { ...get().queueClearedAt, [agentId]: laterOf(get().queueClearedAt[agentId], at)! };
    const state = get().states[agentId];
    set({
      repliedAt,
      queueClearedAt,
      states: state ? { ...get().states, [agentId]: settleReplied(state, repliedAt[agentId]) } : get().states,
    });
  },

  ingestMessage: (message) => {
    // Internal signals are not messages, and nobody leaves their desk for them.
    if (isInternalSignal(message.content)) return;
    const current = get().messages[message.agentId] ?? [];
    if (current.some((item) => item.id === message.id)) return;
    const next = [...current, message].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const messages = { ...get().messages, [message.agentId]: next };
    const selected = get().selectedAgentId === message.agentId;
    if (selected) get().markRead(message.agentId);
    const unread = { ...get().unread };
    if (!selected && message.role === "assistant") {
      unread[message.agentId] = (unread[message.agentId] ?? 0) + 1;
    }
    if (message.role === "user") {
      get().markRead(message.agentId);
      unread[message.agentId] = 0;
    }
    set({ messages, unread });
  },

  setAgentStatus: (agentId, status, summary) => {
    const previous = get().states[agentId];
    const next: AgentStateRecord = {
      agentId,
      status: normalizeStatus(status),
      needsInput: status === "needs_input",
      summary: summary ?? previous?.summary ?? "",
      reason: status === "needs_input" ? "validation" : "",
      source: "demo",
      link: previous?.link ?? null,
      // A question only stands while the agent waits for the answer.
      question: status === "needs_input" ? (summary ?? previous?.question ?? previous?.summary ?? "") : null,
      observedAt: new Date().toISOString(),
      expiresAt: null,
      seenAt: new Date().toISOString(),
    };
    set({ states: { ...get().states, [agentId]: next } });
  },

  sendLocalChat: (agentId, content) => {
    const message: ChatMessage = {
      id: `local-${Date.now()}`,
      agentId,
      role: "user",
      content,
      source: "qg3d",
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    get().ingestMessage(message);
    get().markReplied(agentId);
    get().setAgentStatus(agentId, "working", "Traite ton message.");
    window.setTimeout(() => {
      get().simulateReply(
        agentId,
        `Bien reçu. Je m'en occupe et je reviens vers toi.\n\n> ${content.slice(0, 280)}`,
      );
    }, 1400);
    return message.id;
  },

  simulateReply: (agentId, content) => {
    const message: ChatMessage = {
      id: `reply-${Date.now()}`,
      agentId,
      role: "assistant",
      content,
      source: "demo",
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    get().ingestMessage(message);
    get().setAgentStatus(agentId, "done", "Réponse envoyée dans le fil.");
  },

  openDesk: (panel) => set({ deskPanel: panel }),

  answerSpeaker: async (action, body) => {
    const { speakerAgentId } = await import("./office-sim");
    const agentId = speakerAgentId();
    if (!agentId) return false;
    const text = body.trim() || (action === "approve" ? "Validé." : action === "reject" ? "Refusé." : "");
    if (!text) return false;
    const message: LeoMessage = {
      id: `leo-${Date.now()}`,
      targetAgentId: agentId,
      target: null,
      kind: "answer",
      relatedId: null,
      body: text,
      createdAt: new Date().toISOString(),
      deliveredAt: null,
    };
    if (!get().demoMode) {
      const data = await postToLeoApi("/api/leo/reply", { agentId, action, body: text });
      if (!data) return false;
      if (data.id) message.id = data.id;
    }
    get().markReplied(agentId);
    set({ leoMessages: [...get().leoMessages, message], deskPanel: "reply" });
    return true;
  },

  decideValidation: async (id, status, comment) => {
    const current = get().validations.find((item) => item.id === id);
    if (!current) return false;
    const decidedAt = new Date().toISOString();
    if (!get().demoMode && !(await postToLeoApi("/api/leo/validation", { id, status, comment }))) return false;
    const message: LeoMessage = {
      id: `leo-val-${Date.now()}`,
      targetAgentId: current.agentId,
      target: null,
      kind: "validation_decision",
      relatedId: id,
      body: comment.trim() || status,
      createdAt: decidedAt,
      deliveredAt: null,
    };
    set({
      validations: get().validations.map((item) =>
        item.id === id ? { ...item, status, leoComment: comment, decidedAt } : item,
      ),
      leoMessages: [...get().leoMessages, message],
    });
    // The decision answers the open question. Other pending files still queue the agent.
    const repliedAt = { ...get().repliedAt, [current.agentId]: laterOf(get().repliedAt[current.agentId], decidedAt)! };
    const asking = get().states[current.agentId];
    set({
      repliedAt,
      states: asking ? { ...get().states, [current.agentId]: settleReplied(asking, repliedAt[current.agentId]) } : get().states,
    });
    const more = get().validations.some((item) => item.agentId === current.agentId && item.status === "pending");
    if (!more && get().demoMode) get().setAgentStatus(current.agentId, "working", "Dossier traité.");
    return true;
  },

  sendGrokChat: async (body) => {
    const text = body.trim();
    if (!text) return "";
    const message: LeoMessage = {
      id: `grok-${Date.now()}`,
      targetAgentId: null,
      target: "grok-bot",
      kind: "chat",
      relatedId: null,
      body: text,
      createdAt: new Date().toISOString(),
      deliveredAt: null,
    };
    if (!get().demoMode) {
      const response = await fetch("/api/leo/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = (await response.json().catch(() => ({}))) as { id?: string };
      if (data.id) message.id = data.id;
    } else {
      window.setTimeout(() => {
        const reply: LeoMessage = {
          id: `grok-reply-${Date.now()}`,
          targetAgentId: null,
          target: "grok-bot",
          kind: "grok_reply",
          relatedId: message.id,
          body: "Bien reçu. En production, la réponse arrive par le relais Grok Bot.",
          createdAt: new Date().toISOString(),
          deliveredAt: new Date().toISOString(),
        };
        useQgStore.setState({ leoMessages: [...useQgStore.getState().leoMessages, reply] });
      }, 900);
    }
    set({ leoMessages: [...get().leoMessages, message] });
    return message.id;
  },

  setVoiceLive: (listening, transcript) =>
    set({
      voiceListening: listening,
      voiceTranscript: transcript,
      voiceStatus: listening ? "écoute" : get().voiceStatus,
    }),

  markVoiceSpoken: (key, value) => set({ spokenKeys: { ...get().spokenKeys, [key]: value } }),
  shortened: [],
  setWalkNearby: (id) => {
    if (get().walkNearbyId !== id) set({ walkNearbyId: id });
  },

  sendVoice: async (transcript) => {
    const text = transcript.trim();
    if (!text) {
      set({ voiceListening: false, voiceTranscript: "", voiceStatus: "idle" });
      return;
    }
    const { routeVoice } = await import("./voice-route");
    const { speakerAgentId } = await import("./office-sim");
    const routed = routeVoice(text, get().agents, get().selectedAgentId, speakerAgentId());
    const speakerId = speakerAgentId();
    const targetState = routed.target.kind === "agent" ? get().states[routed.target.id] : null;
    const atDesk =
      routed.target.kind === "agent" &&
      speakerId === routed.target.id &&
      Boolean(targetState?.needsInput || targetState?.status === "needs_input");

    const message: LeoMessage = {
      id: `voice-${Date.now()}`,
      targetAgentId: routed.target.kind === "agent" ? routed.target.id : null,
      target: routed.target.kind === "grok" ? "grok-bot" : null,
      kind: routed.target.kind === "grok" ? "chat" : atDesk ? "answer" : "instruction",
      relatedId: null,
      body: routed.body,
      createdAt: new Date().toISOString(),
      deliveredAt: null,
    };

    if (!get().demoMode) {
      const endpoint =
        routed.target.kind === "grok" ? "/api/leo/chat" : atDesk ? "/api/leo/reply" : "/api/leo/instruction";
      const payload =
        routed.target.kind === "grok"
          ? { body: routed.body }
          : atDesk
            ? { agentId: routed.target.id, action: "answer", body: routed.body }
            : { agentId: routed.target.id, body: routed.body };
      const data = await postToLeoApi(endpoint, payload);
      if (!data) {
        set({ voiceListening: false, voiceTranscript: routed.body, voiceStatus: "idle", voiceLine: "Échec de l'envoi, réessaie." });
        return;
      }
      if (data.id) message.id = data.id;
    }

    if (routed.target.kind === "agent") {
      get().markReplied(routed.target.id);
    }

    const event: ActivityEvent = {
      id: `voice-event-${Date.now()}`,
      agentId: routed.target.kind === "agent" ? routed.target.id : null,
      kind: "voice",
      summary: `À ${routed.target.name} · envoyé · ${routed.body}`,
      status: "envoyé",
      link: message.id,
      occurredAt: message.createdAt,
    };

    set({
      leoMessages: [...get().leoMessages, message],
      voiceListening: false,
      voiceTranscript: routed.body,
      voiceTargetId: routed.target.id,
      voiceTargetName: routed.target.name,
      voiceStatus: "envoyé",
      voiceLine: `Toi : ${routed.body}`,
      voiceEvents: [event, ...get().voiceEvents].slice(0, 20),
    });

    if (get().demoMode) {
      window.setTimeout(async () => {
        const deliveredAt = new Date().toISOString();
        const replyText =
          routed.target.kind === "grok"
            ? "Bien reçu. En production, la réponse arrive par le relais Grok Bot."
            : `Bien reçu. Je m'en occupe.\n\n${routed.body.slice(0, 180)}`;
        if (routed.target.kind === "grok") {
          const reply: LeoMessage = {
            id: `grok-reply-${Date.now()}`,
            targetAgentId: null,
            target: "grok-bot",
            kind: "grok_reply",
            relatedId: message.id,
            body: replyText,
            createdAt: deliveredAt,
            deliveredAt,
          };
          useQgStore.setState({
            leoMessages: useQgStore.getState().leoMessages.map((item) =>
              item.id === message.id ? { ...item, deliveredAt } : item,
            ).concat(reply),
            voiceStatus: "transmis",
            voiceLine: replyText,
            voiceEvents: useQgStore.getState().voiceEvents.map((item) =>
              item.link === message.id
                ? { ...item, status: "transmis", summary: item.summary.replace("envoyé", "transmis") }
                : item,
            ),
          });
        } else {
          get().setAgentStatus(routed.target.id, "done", replyText);
          useQgStore.setState({
            leoMessages: useQgStore.getState().leoMessages.map((item) =>
              item.id === message.id ? { ...item, deliveredAt } : item,
            ),
            voiceStatus: "transmis",
            voiceLine: replyText,
            voiceEvents: useQgStore.getState().voiceEvents.map((item) =>
              item.link === message.id
                ? { ...item, status: "transmis", summary: item.summary.replace("envoyé", "transmis") }
                : item,
            ),
          });
        }
      }, 900);
    }
  },
}));

export function displayStatusOf(agentId: string): ReturnType<typeof effectiveLiveStatus> | "absent" {
  const state = useQgStore.getState().states[agentId];
  if (!state) return "waiting_work";
  return effectiveLiveStatus(state.status, state.observedAt);
}
