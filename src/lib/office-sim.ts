import { DESK_BY_ID, BREAK_SPOTS, MAILBOXES, MEETING_SLOTS, SPEAK_SLOT, WAIT_SLOTS, type StandSlot } from "./office-plan";
import { findPath } from "./pathfinding";
import { besideSeat } from "./furniture-plan";
import { getNpcAction } from "./npc-actions";
import { SEED_WORLD } from "./seed-world";
import { effectiveLiveStatus, isLiveOverride, normalizeStatus } from "./status";
import type { AgentStatus } from "./types";

export type Pose = "sit" | "stand" | "walk";

export type AgentRuntime = {
  id: string;
  x: number;
  z: number;
  yaw: number;
  pose: Pose;
  walkDistance: number;
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  activity: string;
  badge: string | null;
  slotId: string | null;
  holdUntil: number;
  donePulseUntil: number;
  visible: boolean;
};

export type LiveView = {
  status: AgentStatus;
  observedAt: string;
  needsInput: boolean;
};

export type MeetingState = {
  active: boolean;
  reason: string;
  endsAt: number;
};

export type ContactState = {
  active: boolean;
  from: string;
  to: string[];
  summary: string;
  endsAt: number;
};

const SPEED = 1.35;
const STEP = 0.65;

const runtimes = new Map<string, AgentRuntime>();
const reserved = new Map<string, string>();
let meeting: MeetingState = { active: false, reason: "", endsAt: 0 };
let contact: ContactState | null = null;
let mailboxFlags: Record<string, boolean> = {
  "mailbox-reception": false,
  "mailbox-kitchen": false,
};
let liveReader: (id: string) => LiveView = (id) => {
  const state = SEED_WORLD.states.find((item) => item.agentId === id);
  return {
    status: state?.status ?? "waiting_work",
    observedAt: state?.observedAt ?? new Date().toISOString(),
    needsInput: Boolean(state?.needsInput),
  };
};

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function reserve(slotId: string, agentId: string): boolean {
  const owner = reserved.get(slotId);
  if (owner && owner !== agentId) return false;
  reserved.set(slotId, agentId);
  return true;
}

function releaseAgent(agentId: string) {
  for (const [slot, owner] of reserved) {
    if (owner === agentId) reserved.delete(slot);
  }
}

function pickSlot(slots: StandSlot[], agentId: string): StandSlot | null {
  const start = hash(agentId) % slots.length;
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[(start + i) % slots.length];
    if (reserve(slot.id, agentId)) return slot;
  }
  return null;
}

function ensureRuntime(id: string): AgentRuntime {
  const existing = runtimes.get(id);
  if (existing) return existing;
  const agent = SEED_WORLD.agents.find((item) => item.id === id);
  const desk = agent ? DESK_BY_ID.get(agent.deskSlot) : undefined;
  const runtime: AgentRuntime = {
    id,
    x: desk?.seatX ?? 0,
    z: desk?.seatZ ?? 0,
    yaw: desk ? desk.rotY + Math.PI : 0,
    pose: "sit",
    walkDistance: 0,
    path: [],
    pathIndex: 0,
    activity: "desk",
    badge: null,
    slotId: desk?.id ?? null,
    holdUntil: 0,
    donePulseUntil: 0,
    visible: true,
  };
  if (desk) reserve(desk.id, id);
  runtimes.set(id, runtime);
  return runtime;
}

export function initOfficeSim() {
  if (runtimes.size > 0) return;
  for (const agent of SEED_WORLD.agents) ensureRuntime(agent.id);
}

export function setLiveReader(reader: (id: string) => LiveView) {
  liveReader = reader;
}

export function getRuntime(id: string): AgentRuntime | undefined {
  return runtimes.get(id);
}

export function getAllRuntimes(): AgentRuntime[] {
  return [...runtimes.values()];
}

export function getMeeting(): MeetingState {
  return meeting;
}

export function getContact(): ContactState | null {
  return contact;
}

export function getMailboxFlags(): Record<string, boolean> {
  return mailboxFlags;
}

function goTo(runtime: AgentRuntime, x: number, z: number, activity: string, slotId: string | null) {
  const path = findPath(runtime.x, runtime.z, x, z);
  runtime.path = path.length > 0 ? path : [{ x, z }];
  runtime.pathIndex = 0;
  runtime.activity = activity;
  runtime.slotId = slotId;
  runtime.pose = "walk";
  runtime.badge = null;
}

function arrive(runtime: AgentRuntime, pose: Pose, yaw: number) {
  runtime.path = [];
  runtime.pathIndex = 0;
  runtime.pose = pose;
  runtime.yaw = yaw;
}

function deskGoal(agentId: string): { x: number; z: number; yaw: number; slotId: string; beside: { x: number; z: number } } | null {
  const agent = SEED_WORLD.agents.find((item) => item.id === agentId);
  if (!agent) return null;
  const desk = DESK_BY_ID.get(agent.deskSlot);
  if (!desk) return null;
  return { x: desk.seatX, z: desk.seatZ, yaw: desk.rotY + Math.PI, slotId: desk.id, beside: besideSeat(desk) };
}

function scheduleActivity(agentId: string, now: Date): { kind: string; slot?: StandSlot } {
  const hour = now.getHours() + now.getMinutes() / 60;
  const roll = hash(`${agentId}:${now.getHours()}:${Math.floor(now.getMinutes() / 12)}`) % 100;
  if (hour < 7.5 || hour >= 21.5) return { kind: "absent" };
  if (hour >= 12 && hour < 13.6 && roll < 70) return { kind: "lunch" };
  if (roll < 8) return { kind: "coffee" };
  if (roll < 14) return { kind: "relax" };
  if (roll < 20 && hour > 10 && hour < 17) return { kind: "outdoor" };
  return { kind: "desk" };
}

function sendToDesk(runtime: AgentRuntime) {
  const goal = deskGoal(runtime.id);
  if (!goal) return;
  releaseAgent(runtime.id);
  reserve(goal.slotId, runtime.id);
  const dist = Math.hypot(runtime.x - goal.x, runtime.z - goal.z);
  if (dist < 0.35) {
    runtime.x = goal.x;
    runtime.z = goal.z;
    arrive(runtime, "sit", goal.yaw);
    runtime.activity = "desk";
    runtime.slotId = goal.slotId;
    runtime.visible = true;
    return;
  }
  runtime.visible = true;
  goTo(runtime, goal.x, goal.z, "desk", goal.slotId);
}

function sendToSlot(runtime: AgentRuntime, slot: StandSlot, activity: string, badge: string | null) {
  releaseAgent(runtime.id);
  reserve(slot.id, runtime.id);
  runtime.visible = true;
  runtime.badge = badge;
  const dist = Math.hypot(runtime.x - slot.x, runtime.z - slot.z);
  if (dist < 0.4) {
    runtime.x = slot.x;
    runtime.z = slot.z;
    arrive(runtime, "stand", slot.yaw);
    runtime.activity = activity;
    runtime.slotId = slot.id;
    return;
  }
  goTo(runtime, slot.x, slot.z, activity, slot.id);
  runtime.badge = badge;
}

export function startGlobalMeeting(reason: string, now = Date.now()) {
  meeting = { active: true, reason, endsAt: now + 60_000 };
  contact = null;
  for (const agent of SEED_WORLD.agents) {
    const runtime = ensureRuntime(agent.id);
    const slot = pickSlot(MEETING_SLOTS, agent.id) ?? MEETING_SLOTS[hash(agent.id) % MEETING_SLOTS.length];
    sendToSlot(runtime, slot, "meeting", "Réunion");
    runtime.holdUntil = meeting.endsAt;
  }
}

export function startContact(from: string, to: string[], summary: string, now = Date.now()) {
  const recipients = to.filter((id) => id !== from);
  if (recipients.length === 0) return;
  contact = {
    active: true,
    from,
    to: recipients,
    summary,
    endsAt: now + (recipients.length === 1 ? 10_000 : 30_000),
  };
  const sender = ensureRuntime(from);
  if (recipients.length === 1) {
    const goal = deskGoal(recipients[0]);
    if (goal) {
      sendToSlot(
        sender,
        { id: `visit-${recipients[0]}`, ...goal.beside, yaw: goal.yaw },
        "contact",
        "Visite",
      );
      sender.holdUntil = contact.endsAt;
    }
  } else {
    const group = [from, ...recipients];
    for (const id of group) {
      const runtime = ensureRuntime(id);
      const slot = pickSlot(MEETING_SLOTS, id) ?? MEETING_SLOTS[0];
      sendToSlot(runtime, slot, "contact", "Échange");
      runtime.holdUntil = contact.endsAt;
    }
  }
}

export function startNpcAction(agentId: string, type: string, now = Date.now()) {
  const def = getNpcAction(type);
  if (!def) return;
  const box = MAILBOXES[def.destination];
  const runtime = ensureRuntime(agentId);
  sendToSlot(
    runtime,
    { id: box.id, x: box.standX, z: box.standZ, yaw: box.yaw },
    `npc:${type}`,
    def.badge,
  );
  runtime.holdUntil = now + def.durationSec * 1000 + 12_000;
  mailboxFlags = {
    ...mailboxFlags,
    [def.destination]: def.objectEffect === "flag-up",
  };
}

function followPath(runtime: AgentRuntime, dt: number) {
  if (runtime.pathIndex >= runtime.path.length) {
    const yaw = runtime.yaw;
    const pose: Pose = runtime.activity === "desk" ? "sit" : "stand";
    arrive(runtime, pose, yaw);
    return;
  }
  const target = runtime.path[runtime.pathIndex];
  const dx = target.x - runtime.x;
  const dz = target.z - runtime.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.08) {
    runtime.pathIndex += 1;
    if (runtime.pathIndex >= runtime.path.length) {
      const pose: Pose = runtime.activity === "desk" ? "sit" : "stand";
      const desk = deskGoal(runtime.id);
      const yaw = runtime.activity === "desk" && desk ? desk.yaw : runtime.yaw;
      if (runtime.activity === "desk" && desk) {
        runtime.x = desk.x;
        runtime.z = desk.z;
      }
      arrive(runtime, pose, yaw);
    }
    return;
  }
  const step = Math.min(dist, SPEED * dt);
  runtime.x += (dx / dist) * step;
  runtime.z += (dz / dist) * step;
  runtime.yaw = Math.atan2(dx, dz);
  runtime.walkDistance += step;
  runtime.pose = "walk";
}

function decide(runtime: AgentRuntime, nowMs: number, clock: Date) {
  const live = liveReader(runtime.id);
  const status = effectiveLiveStatus(normalizeStatus(live.status), live.observedAt, nowMs);
  if (status === "done") {
    if (runtime.donePulseUntil < nowMs) runtime.donePulseUntil = nowMs + 28_000;
  }

  if (meeting.active && nowMs < meeting.endsAt) return;
  if (meeting.active && nowMs >= meeting.endsAt) {
    meeting = { active: false, reason: "", endsAt: 0 };
  }

  if (contact?.active && nowMs < contact.endsAt) {
    const involved = runtime.id === contact.from || contact.to.includes(runtime.id);
    if (involved) return;
  }
  if (contact?.active && nowMs >= contact.endsAt) contact = null;

  if (runtime.activity.startsWith("npc:") && nowMs < runtime.holdUntil) return;
  if ((runtime.activity === "contact" || runtime.activity === "meeting") && nowMs < runtime.holdUntil) {
    return;
  }

  if (runtime.id === HECTOR_ID && hectorErrand) return;
  if (runtime.id === HECTOR_ID) {
    if (runtime.activity !== "desk") sendToDesk(runtime);
    else if (runtime.pose !== "walk" && runtime.pose !== "sit") sendToDesk(runtime);
    runtime.visible = true;
    return;
  }

  const liveNow = liveReader(runtime.id);
  const stillWaiting = liveNow.needsInput && answered.get(runtime.id) !== liveNow.observedAt;
  if (stillWaiting) {
    const index = Math.max(0, waitQueue.indexOf(runtime.id));
    const slot = index === 0 ? SPEAK_SLOT : (WAIT_SLOTS[index - 1] ?? WAIT_SLOTS[WAIT_SLOTS.length - 1]);
    const activity = index === 0 ? "speaking" : "waiting";
    if (runtime.activity !== activity || runtime.slotId !== slot.id) {
      sendToSlot(runtime, slot, activity, "?");
    }
    runtime.visible = true;
    return;
  }

  if (runtime.activity === "waiting" || runtime.activity === "speaking") {
    sendToDesk(runtime);
    return;
  }

  if (isLiveOverride(status)) {
    // Already on the way: planning again would pull back to the cell centre.
    if (runtime.activity !== "desk" || (runtime.pose !== "walk" && runtime.pose !== "sit")) sendToDesk(runtime);
    runtime.visible = true;
    return;
  }

  if (status === "absent" || status === "error") {
    // Already on the way: planning again would pull back to the cell centre.
    if (runtime.activity !== "desk" || (runtime.pose !== "walk" && runtime.pose !== "sit")) sendToDesk(runtime);
    runtime.visible = true;
    return;
  }

  if (status === "on_break") {
    if (runtime.activity !== "coffee") {
      const slot = pickSlot(BREAK_SPOTS.coffee, runtime.id);
      if (slot) sendToSlot(runtime, slot, "coffee", null);
    }
    return;
  }

  const plan = scheduleActivity(runtime.id, clock);
  if (plan.kind === "absent") {
    runtime.visible = false;
    runtime.pose = "stand";
    runtime.activity = "absent";
    runtime.path = [];
    releaseAgent(runtime.id);
    return;
  }

  if (plan.kind === "desk") {
    if (runtime.activity !== "desk") sendToDesk(runtime);
    else if (runtime.pose !== "walk" && runtime.pose !== "sit") sendToDesk(runtime);
    runtime.visible = true;
    return;
  }

  if (runtime.activity !== plan.kind) {
    const slots = BREAK_SPOTS[plan.kind] ?? BREAK_SPOTS.relax;
    const slot = pickSlot(slots, runtime.id);
    if (slot) sendToSlot(runtime, slot, plan.kind, null);
  }
}

const waitQueue: string[] = [];
const answered = new Map<string, string>();
const HECTOR_ID = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
let hectorErrand: { targetId: string; phase: "go" | "hold" | "back"; until: number } | null = null;

function syncWaitQueue() {
  for (const agent of SEED_WORLD.agents) {
    const live = liveReader(agent.id);
    const waiting = live.needsInput && answered.get(agent.id) !== live.observedAt;
    const index = waitQueue.indexOf(agent.id);
    if (waiting && index < 0) waitQueue.push(agent.id);
    if (!waiting && index >= 0) waitQueue.splice(index, 1);
  }
}

export function waitingAgentIds(): string[] {
  syncWaitQueue();
  return [...waitQueue];
}

export function speakerAgentId(): string | null {
  syncWaitQueue();
  return waitQueue[0] ?? null;
}

export function markAnswered(agentId: string) {
  const live = liveReader(agentId);
  answered.set(agentId, live.observedAt);
  const index = waitQueue.indexOf(agentId);
  if (index >= 0) waitQueue.splice(index, 1);
}

export function localReplyNote(agentId: string): string | null {
  const live = liveReader(agentId);
  return answered.get(agentId) === live.observedAt ? "réponse transmise" : null;
}

export function startHectorErrand(targetId: string) {
  if (!targetId || targetId === HECTOR_ID) return;
  hectorErrand = { targetId, phase: "go", until: 0 };
}

function tickHector(nowMs: number) {
  if (!hectorErrand) return;
  const runtime = ensureRuntime(HECTOR_ID);
  if (hectorErrand.phase === "go") {
    const goal = deskGoal(hectorErrand.targetId);
    if (!goal) {
      hectorErrand = null;
      return;
    }
    if (runtime.activity !== "errand" || runtime.slotId !== `errand-${hectorErrand.targetId}`) {
      sendToSlot(
        runtime,
        { id: `errand-${hectorErrand.targetId}`, ...goal.beside, yaw: goal.yaw },
        "errand",
        "consigne de Léo",
      );
    }
    if (runtime.pose !== "walk" && Math.hypot(runtime.x - goal.beside.x, runtime.z - goal.beside.z) < 0.45) {
      hectorErrand = { ...hectorErrand, phase: "hold", until: nowMs + 3500 };
      runtime.badge = "consigne de Léo";
    }
    return;
  }
  if (hectorErrand.phase === "hold") {
    runtime.badge = "consigne de Léo";
    if (nowMs >= hectorErrand.until) hectorErrand = { ...hectorErrand, phase: "back", until: 0 };
    return;
  }
  if (runtime.activity !== "desk" || runtime.pose === "walk") sendToDesk(runtime);
  if (runtime.pose === "sit") hectorErrand = null;
}

let lastDecide = 0;

export function tickOffice(dt: number, nowMs = Date.now()) {
  initOfficeSim();
  const clock = new Date(nowMs);
  const shouldDecide = nowMs - lastDecide > 400;
  if (shouldDecide) {
    lastDecide = nowMs;
    syncWaitQueue();
  }
  for (const agent of SEED_WORLD.agents) {
    const runtime = ensureRuntime(agent.id);
    if (shouldDecide) decide(runtime, nowMs, clock);
    if (runtime.pose === "walk") followPath(runtime, dt);
  }
  if (shouldDecide) tickHector(nowMs);
}

export function walkPhase(runtime: AgentRuntime): number {
  return (runtime.walkDistance / STEP) * Math.PI * 2;
}
