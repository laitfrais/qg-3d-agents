/*
 * Who is waiting for Léo. An agent asks through its state (question) and stays
 * asking until Léo writes to it after that report; a newer report asks again.
 * Formal validations are apart: only a decision removes them.
 */

import { isAsking } from "./announce";
import type { AgentStateRecord, ValidationItem } from "./types";

export function isAwaitingLeo(agentId: string, state: AgentStateRecord | undefined, validations: ValidationItem[]): boolean {
  return Boolean(state && isAsking(state)) || validations.some((item) => item.agentId === agentId && item.status === "pending");
}

/** The later of two instants; either may be missing. */
export function laterOf(a: string | undefined, b: string | undefined): string | undefined {
  if (!a || !b) return a || b;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

/** The state once Léo's reply is taken into account. `repliedAt` older than the report changes nothing. */
export function settleReplied(state: AgentStateRecord, repliedAt: string | undefined): AgentStateRecord {
  if (!repliedAt || !isAsking(state) || !(Date.parse(repliedAt) >= Date.parse(state.observedAt))) return state;
  return {
    ...state,
    status: state.status === "needs_input" ? "working" : state.status,
    needsInput: false,
    question: null,
    // Nothing left to read aloud: the question was answered.
    summary: "",
    reason: "replied",
  };
}
