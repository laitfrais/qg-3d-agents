import type { AgentStatus, DisplayStatus } from "./types";

export type LiveStatus = Exclude<AgentStatus, "idle" | "offline">;

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  needs_input: "Attend ta réponse",
  working: "Au travail",
  done: "Terminé",
  waiting_work: "Attend du travail",
  on_break: "En pause",
  absent: "Absent",
  error: "Erreur",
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

export function normalizeStatus(status: string | null | undefined): LiveStatus {
  if (status === "idle" || status === "offline") return "waiting_work";
  if (
    status === "waiting_work" ||
    status === "working" ||
    status === "on_break" ||
    status === "needs_input" ||
    status === "done" ||
    status === "error"
  ) {
    return status;
  }
  return "waiting_work";
}

export function effectiveLiveStatus(
  status: AgentStatus,
  observedAt: string,
  now = Date.now(),
): LiveStatus {
  const normalized = normalizeStatus(status);
  if (normalized === "done") {
    const age = now - new Date(observedAt).getTime();
    if (Number.isFinite(age) && age > 5 * 60 * 1000) return "waiting_work";
  }
  return normalized;
}

export function isLiveOverride(status: AgentStatus): boolean {
  const normalized = normalizeStatus(status);
  return normalized === "working" || normalized === "needs_input";
}
