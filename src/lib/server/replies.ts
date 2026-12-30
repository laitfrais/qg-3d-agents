import type { SupabaseClient } from "@supabase/supabase-js";
import { isAsking } from "@/lib/announce";
import type { AgentStateRecord } from "@/lib/types";

/**
 * For each asking agent, when Léo last wrote to it from the QG since the question.
 * Queried per agent, so that the limits of the loaded histories cannot lose a reply.
 * Imported conversations and messages between agents do not count.
 */
export async function loadReplies(
  supabase: SupabaseClient,
  worldId: string,
  states: AgentStateRecord[],
): Promise<Record<string, string>> {
  const replies: Record<string, string> = {};
  await Promise.all(
    states.filter(isAsking).map(async (state) => {
      const results = await Promise.all([
        supabase
          .from("leo_messages")
          .select("created_at")
          .eq("world_id", worldId)
          .eq("target_agent_id", state.agentId)
          .in("kind", ["answer", "chat", "instruction", "validation_decision"])
          .eq("imported", false)
          .gte("created_at", state.observedAt)
          .order("created_at", { ascending: false })
          .limit(1),
        supabase
          .from("agent_messages")
          .select("created_at")
          .eq("world_id", worldId)
          .eq("agent_id", state.agentId)
          .eq("role", "user")
          .eq("source", "qg3d")
          .gte("created_at", state.observedAt)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      // A failed read counts as no reply: the agent stays in the queue.
      const times = results.flatMap((result) => (result.data ?? []).map((row) => String(row.created_at)));
      if (times.length > 0) replies[state.agentId] = times.sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    }),
  );
  return replies;
}
