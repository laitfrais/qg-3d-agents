import type { SupabaseClient } from "@supabase/supabase-js";
import { isAsking } from "@/lib/announce";
import type { AgentStateRecord, ValidationItem } from "@/lib/types";

export type ReplyTimes = {
  /** Latest message that answers the open question, including a dossier decision. */
  replies: Record<string, string>;
  /** Latest chat reply. A dossier decision does not clear older pending files from the queue. */
  queueReplies: Record<string, string>;
};

const QUESTION_KINDS = ["answer", "chat", "instruction", "validation_decision"];
const QUEUE_KINDS = new Set(["answer", "chat", "instruction"]);

/**
 * Latest QG reply per agent who is asking or still has a pending file.
 * Queried per agent, so the limits of the loaded histories cannot lose a reply.
 * Imported conversations and messages between agents do not count.
 */
export async function loadReplies(
  supabase: SupabaseClient,
  worldId: string,
  states: AgentStateRecord[],
  validations: ValidationItem[] = [],
): Promise<ReplyTimes> {
  const replies: Record<string, string> = {};
  const queueReplies: Record<string, string> = {};
  const pending = new Set(validations.filter((item) => item.status === "pending").map((item) => item.agentId));
  const agentIds = new Set<string>();
  for (const state of states) {
    if (isAsking(state) || pending.has(state.agentId)) agentIds.add(state.agentId);
  }
  for (const agentId of pending) agentIds.add(agentId);

  await Promise.all(
    [...agentIds].map(async (agentId) => {
      const results = await Promise.all([
        supabase
          .from("leo_messages")
          .select("created_at, kind")
          .eq("world_id", worldId)
          .eq("target_agent_id", agentId)
          .in("kind", QUESTION_KINDS)
          .eq("imported", false)
          .order("created_at", { ascending: false })
          .limit(40),
        supabase
          .from("agent_messages")
          .select("created_at")
          .eq("world_id", worldId)
          .eq("agent_id", agentId)
          .eq("role", "user")
          .eq("source", "qg3d")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      // A failed read counts as no reply: the agent stays in the queue.
      const leoRows = (results[0].data ?? []) as Array<{ created_at: string; kind?: string }>;
      const chatRows = (results[1].data ?? []) as Array<{ created_at: string }>;
      const questionTimes = [
        ...leoRows.map((row) => String(row.created_at)),
        ...chatRows.map((row) => String(row.created_at)),
      ];
      const queueTimes = [
        ...leoRows.filter((row) => QUEUE_KINDS.has(String(row.kind ?? ""))).map((row) => String(row.created_at)),
        ...chatRows.map((row) => String(row.created_at)),
      ];
      const latest = (times: string[]) => times.sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      if (questionTimes.length > 0) replies[agentId] = latest(questionTimes);
      if (queueTimes.length > 0) queueReplies[agentId] = latest(queueTimes);
    }),
  );
  return { replies, queueReplies };
}
