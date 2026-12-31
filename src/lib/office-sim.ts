import { DESK_BY_ID, SPEAK_SLOT, WAIT_SLOTS, type StandSlot } from "./office-plan";
import { findPath } from "./pathfinding";
import { lineOfSight, getNavGrid } from "./nav-grid";
import { besideSeat } from "./furniture-plan";
import { SEED_WORLD } from "./seed-world";
import { effectiveLiveStatus, normalizeStatus } from "./status";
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

const SPEED = 1.35;
/** Ground covered by one full cycle (two steps) of the walk animation. */
export const STRIDE = 1.5;

const runtimes = new Map<string, AgentRuntime>();
const reserved = new Map<string, string>();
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

type OfficeAgent = { id: string; deskSlot: string; externalId?: string };

let officeAgents: OfficeAgent[] = SEED_WORLD.agents;

function agentFor(id: string): OfficeAgent | undefined {
  return (
    officeAgents.find((item) => item.id === id) ??
    SEED_WORLD.agents.find((item) => item.id === id || item.externalId === id)
  );
}

/** Live rows can use the database id. The desk still comes from that agent. */
export function setOfficeAgents(agents: OfficeAgent[]) {
  officeAgents = agents.length > 0 ? agents : SEED_WORLD.agents;
  for (const agent of officeAgents) ensureRuntime(agent.id);
}

function ensureRuntime(id: string): AgentRuntime {
  const existing = runtimes.get(id);
  if (existing) return existing;
  const agent = agentFor(id);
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
  for (const agent of officeAgents) ensureRuntime(agent.id);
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
  const agent = agentFor(agentId);
  if (!agent) return null;
  const desk = DESK_BY_ID.get(agent.deskSlot);
  if (!desk) return null;
  return { x: desk.seatX, z: desk.seatZ, yaw: desk.rotY + Math.PI, slotId: desk.id, beside: besideSeat(desk) };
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
  return reasonKey(liveReader(agentId)) !== "";
}

function decide(runtime: AgentRuntime, nowMs: number) {
  const live = liveReader(runtime.id);
  const status = effectiveLiveStatus(normalizeStatus(live.status), live.observedAt, nowMs);
  if (status === "done") {
    if (runtime.donePulseUntil < nowMs) runtime.donePulseUntil = nowMs + 28_000;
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

  // Whatever their status and the hour, everyone else waits for work at their desk.
  keepAtDesk(runtime);
}

const waitQueue: string[] = [];

function syncWaitQueue() {
  for (const agent of officeAgents) {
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
  }
}

export function tickOffice(dt: number, nowMs = Date.now()) {
  initOfficeSim();
  if (!worldReady()) return;
  const shouldDecide = !placed || nowMs - lastDecide > 400;
  if (shouldDecide) {
    lastDecide = nowMs;
    syncWaitQueue();
  }
  for (const agent of officeAgents) {
    const runtime = ensureRuntime(agent.id);
    if (shouldDecide) decide(runtime, nowMs);
    if (placed && runtime.pose === "walk") followPath(runtime, dt);
  }
  if (!placed) placeEveryone();
}
