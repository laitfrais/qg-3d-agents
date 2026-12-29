import { DESK_BY_ID, BREAK_SPOTS, MAILBOXES, MEETING_SLOTS, SPEAK_SLOT, WAIT_SLOTS, type StandSlot } from "./office-plan";
import { findPath } from "./pathfinding";
import { lineOfSight, getNavGrid } from "./nav-grid";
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
  /** The way to face once the walk is over. */
  goalYaw: number;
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
  /** A question waiting for Léo's answer. */
  question?: string | null;
  /** Ids of this agent's validations still to be decided. */
  pendingValidations?: string[];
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
/** Ground covered by one full cycle (two steps) of the walk animation. */
export const STRIDE = 1.5;

const runtimes = new Map<string, AgentRuntime>();
const reserved = new Map<string, string>();
let meeting: MeetingState = { active: false, reason: "", endsAt: 0 };
let contact: ContactState | null = null;
let mailboxFlags: Record<string, boolean> = {
  "mailbox-reception": false,
  "mailbox-kitchen": false,
};
/* Until the first data has arrived, nobody moves: see placeEveryone. */
let worldReady: () => boolean = () => false;
let placed = false;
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
    goalYaw: desk ? desk.rotY + Math.PI : 0,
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

export function setWorldReady(ready: () => boolean) {
  worldReady = ready;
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

type Spot = { x: number; z: number; yaw: number };

/** Grid path from where the agent stands now to the exact spot. */
function route(fromX: number, fromZ: number, to: { x: number; z: number }): Array<{ x: number; z: number }> {
  const grid = getNavGrid();
  const path = findPath(fromX, fromZ, to.x, to.z, grid);
  // The path starts at the middle of the current cell: do not step back to it.
  if (path.length > 1 && lineOfSight(grid, fromX, fromZ, path[1].x, path[1].z)) path.shift();
  // It ends at a cell middle too: finish on the spot itself.
  const last = path[path.length - 1];
  const before = path[path.length - 2];
  if (last && before && lineOfSight(grid, before.x, before.z, to.x, to.z)) path.pop();
  path.push({ x: to.x, z: to.z });
  return path;
}

function goTo(runtime: AgentRuntime, spot: Spot, activity: string, slotId: string | null) {
  runtime.activity = activity;
  runtime.slotId = slotId;
  runtime.goalYaw = spot.yaw;
  runtime.badge = null;
  runtime.visible = true;
  if (Math.hypot(runtime.x - spot.x, runtime.z - spot.z) < 0.02) {
    arrive(runtime);
    return;
  }
  runtime.path = route(runtime.x, runtime.z, spot);
  runtime.pathIndex = 0;
  runtime.pose = "walk";
}

function arrive(runtime: AgentRuntime) {
  runtime.path = [];
  runtime.pathIndex = 0;
  runtime.pose = runtime.activity === "desk" ? "sit" : "stand";
  runtime.yaw = runtime.goalYaw;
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
  goTo(runtime, goal, "desk", goal.slotId);
}

/** Sends to the desk unless already there or on the way. */
function keepAtDesk(runtime: AgentRuntime) {
  if (runtime.activity !== "desk" || (runtime.pose !== "walk" && runtime.pose !== "sit")) sendToDesk(runtime);
  runtime.visible = true;
}

function sendToSlot(runtime: AgentRuntime, slot: StandSlot, activity: string, badge: string | null) {
  releaseAgent(runtime.id);
  reserve(slot.id, runtime.id);
  goTo(runtime, slot, activity, slot.id);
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
  let budget = SPEED * dt;
  // One frame may go past a corner: spend the whole distance along the path.
  while (budget > 0 && runtime.pathIndex < runtime.path.length) {
    const target = runtime.path[runtime.pathIndex];
    const dx = target.x - runtime.x;
    const dz = target.z - runtime.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) runtime.yaw = Math.atan2(dx, dz);
    if (dist <= budget) {
      runtime.x = target.x;
      runtime.z = target.z;
      runtime.walkDistance += dist;
      budget -= dist;
      runtime.pathIndex += 1;
    } else {
      runtime.x += (dx / dist) * budget;
      runtime.z += (dz / dist) * budget;
      runtime.walkDistance += budget;
      budget = 0;
    }
  }
  if (runtime.pathIndex >= runtime.path.length) arrive(runtime);
}

/**
 * Why this agent needs Léo right now, as a key: it changes when a new question
 * or file shows up. Empty when nothing is expected from him.
 */
function reasonKey(live: LiveView): string {
  const asking = live.needsInput || Boolean(live.question);
  const pending = live.pendingValidations ?? [];
  if (!asking && pending.length === 0) return "";
  return `${asking ? live.observedAt : ""}|${[...pending].sort().join(",")}`;
}

function needsLeo(agentId: string): boolean {
  const key = reasonKey(liveReader(agentId));
  return key !== "" && answered.get(agentId) !== key;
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

  if (needsLeo(runtime.id)) {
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

  if (runtime.id === HECTOR_ID) {
    if (!hectorErrand) keepAtDesk(runtime);
    return;
  }

  if (isLiveOverride(status) || status === "absent" || status === "error") {
    keepAtDesk(runtime);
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
    // Walk out by the end of the corridor, and only then leave the scene.
    if (runtime.activity !== "absent") {
      releaseAgent(runtime.id);
      goTo(runtime, BREAK_SPOTS.exit[hash(runtime.id) % BREAK_SPOTS.exit.length], "absent", null);
    } else if (runtime.pose !== "walk") {
      runtime.visible = false;
    }
    return;
  }

  if (plan.kind === "desk") {
    keepAtDesk(runtime);
    return;
  }

  if (runtime.activity !== plan.kind) {
    const slots = BREAK_SPOTS[plan.kind] ?? BREAK_SPOTS.relax;
    const slot = pickSlot(slots, runtime.id);
    if (slot) sendToSlot(runtime, slot, plan.kind, null);
  }
}

const waitQueue: string[] = [];
/** Reason already answered, per agent. */
const answered = new Map<string, string>();
/** State that was current when Léo answered, for the « réponse transmise » tag. */
const noted = new Map<string, string>();
const HECTOR_ID = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
let hectorErrand: { targetId: string; phase: "go" | "hold" | "back"; until: number } | null = null;

function syncWaitQueue() {
  for (const agent of SEED_WORLD.agents) {
    const waiting = needsLeo(agent.id);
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
  answered.set(agentId, reasonKey(live));
  noted.set(agentId, live.observedAt);
  const index = waitQueue.indexOf(agentId);
  if (index >= 0) waitQueue.splice(index, 1);
}

export function localReplyNote(agentId: string): string | null {
  return noted.get(agentId) === liveReader(agentId).observedAt ? "réponse transmise" : null;
}

export function startHectorErrand(targetId: string) {
  if (!targetId || targetId === HECTOR_ID) return;
  hectorErrand = { targetId, phase: "go", until: 0 };
}

function tickHector(nowMs: number) {
  if (!hectorErrand) return;
  const runtime = ensureRuntime(HECTOR_ID);
  if (needsLeo(HECTOR_ID)) {
    hectorErrand = null;
    return;
  }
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
  keepAtDesk(runtime);
  if (runtime.pose === "sit") hectorErrand = null;
}

let lastDecide = 0;

/**
 * First look at the data: everyone is already where their state says (queue
 * included). Every change after that is walked.
 */
function placeEveryone() {
  placed = true;
  for (const runtime of runtimes.values()) {
    const end = runtime.path[runtime.path.length - 1];
    if (runtime.pose !== "walk" || !end) continue;
    runtime.x = end.x;
    runtime.z = end.z;
    arrive(runtime);
    if (runtime.activity === "absent") runtime.visible = false;
  }
}

export function tickOffice(dt: number, nowMs = Date.now()) {
  initOfficeSim();
  if (!worldReady()) return;
  const clock = new Date(nowMs);
  const shouldDecide = !placed || nowMs - lastDecide > 400;
  if (shouldDecide) {
    lastDecide = nowMs;
    syncWaitQueue();
  }
  for (const agent of SEED_WORLD.agents) {
    const runtime = ensureRuntime(agent.id);
    if (shouldDecide) decide(runtime, nowMs, clock);
    if (placed && runtime.pose === "walk") followPath(runtime, dt);
  }
  if (shouldDecide) tickHector(nowMs);
  if (!placed) placeEveryone();
}
