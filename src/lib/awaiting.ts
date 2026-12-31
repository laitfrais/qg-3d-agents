/*
 * Who is waiting for Léo. An agent asks through its state (question) and stays
 * asking until Léo writes to it after that report; a newer report asks again.
 * A chat reply also sends the agent back to its desk even when a formal
 * validation created before that reply is still pending. The file stays
 * decidable; only a newer question or validation brings the agent back.
 */

import { isAsking } from "./announce";
import type { AgentStateRecord, ValidationItem } from "./types";

function time(value: string): number {
  return Date.parse(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
}

/** True when `later` is the same instant as `earlier`, or after it. */
export function replyCovers(earlier: string, later: string | undefined): boolean {
  if (!later) return false;
  const start = time(earlier);
  const reply = time(later);
  if (Number.isNaN(start) || Number.isNaN(reply)) return false;
  return reply >= start;
}

/** A pending file still holds the agent in the queue until a later chat reply. */
export function validationHoldsQueue(item: ValidationItem, queueClearedAt: string | undefined): boolean {
  return item.status === "pending" && !replyCovers(item.createdAt, queueClearedAt);
}

/**
 * True when Léo still owes this agent a look: a question newer than his last
 * reply, or a pending validation created after that reply. Status is ignored:
 * on_break, offline, done and waiting_work still come to the desk.
 * `repliedAt` is optional because callers usually pass a state already settled
 * against that reply.
 */
export function isAwaitingLeo(
  agentId: string,
  state: AgentStateRecord | undefined,
  validations: ValidationItem[],
  queueClearedAt?: string,
  repliedAt?: string,
): boolean {
  if (state && isAsking(state) && !replyCovers(state.observedAt, repliedAt)) return true;
  return validations.some((item) => item.agentId === agentId && validationHoldsQueue(item, queueClearedAt));
}

/** Something Léo still has to decide, whether or not the agent is standing in front of him. */
export function needsDecision(agentId: string, state: AgentStateRecord | undefined, validations: ValidationItem[]): boolean {
  if (state && isAsking(state)) return true;
  return validations.some((item) => item.agentId === agentId && item.status === "pending");
}

/** The later of two instants; either may be missing. */
export function laterOf(a: string | undefined, b: string | undefined): string | undefined {
  if (!a || !b) return a || b;
  return time(b) > time(a) ? b : a;
}

/** The state once Léo's reply is taken into account. `repliedAt` older than the report changes nothing. */
export function settleReplied(state: AgentStateRecord, repliedAt: string | undefined): AgentStateRecord {
  if (!repliedAt || !isAsking(state) || !replyCovers(state.observedAt, repliedAt)) return state;
  return {
    ...state,
    status: state.status === "needs_input" ? "working" : state.status,
    needsInput: false,
    question: null,
    summary: "",
    reason: "replied",
  };
}
