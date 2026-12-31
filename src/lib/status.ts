import type { AgentStatus, DisplayStatus } from "./types";

export type LiveStatus = Exclude<AgentStatus, "idle" | "offline">;

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  needs_input: "Attend ta validation",
  working: "En cours",
  done: "En attente de travail",
  waiting_work: "En attente de travail",
  on_break: "En pause",
  absent: "Absent",
  error: "Bloqué",
};

export const STATUS_COLOR: Record<DisplayStatus, string> = {
  needs_input: "#f0b429",
  working: "#3ecf8e",
  done: "#5b8cff",
  waiting_work: "#93a4bd",
  on_break: "#c084fc",
  absent: "#64748b",
  error: "#f07178",
};

/** An old report only matters for someone supposedly busy: waiting for work does not go silent. */
export function showsSilent(status: DisplayStatus, stale: boolean): boolean {
  return stale && status !== "waiting_work" && status !== "done";
}

export function normalizeStatus(status: string | null | undefined): AgentStatus {
  if (status === "idle") return "waiting_work";
  if (status === "offline" || status === "absent" || status === "Absent") return "offline";
  if (status === "paused" || status === "pause" || status === "En pause") return "on_break";
  if (
    status === "waiting_work" ||
    status === "working" ||
    status === "on_break" ||
    status === "needs_input" ||
    status === "done" ||
    status === "error" ||
    status === "offline"
  ) {
    return status;
  }
  return "waiting_work";
}

export function effectiveLiveStatus(
  status: AgentStatus,
  observedAt: string,
  now = Date.now(),
): DisplayStatus {
  const normalized = normalizeStatus(status);
  if (normalized === "offline") return "absent";
  if (normalized === "done") {
    const age = now - new Date(observedAt).getTime();
    if (Number.isFinite(age) && age > 5 * 60 * 1000) return "waiting_work";
  }
  if (normalized === "idle") return "waiting_work";
  return normalized;
}

export function isLiveOverride(status: AgentStatus | DisplayStatus): boolean {
  return status === "working" || status === "needs_input";
}
