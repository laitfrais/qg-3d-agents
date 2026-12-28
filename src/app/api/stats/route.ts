import { requireIdentity } from "../../../../cursor/identity";
import { getServiceClient, worldId } from "@/lib/server/supabase";
import { SEED_WORLD } from "@/lib/seed-world";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const supabase = getServiceClient();
  if (!supabase || !worldId()) {
    const counts: Record<string, number> = {};
    for (const state of SEED_WORLD.states) {
      counts[state.status] = (counts[state.status] ?? 0) + 1;
    }
    return Response.json(
      { demo: true, counts, workTime: null },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const { data: counts } = await supabase.from("agent_state").select("status").eq("world_id", worldId());
  const tallies: Record<string, number> = {};
  for (const row of counts ?? []) {
    const status = String(row.status);
    tallies[status] = (tallies[status] ?? 0) + 1;
  }
  const { data: workTime } = await supabase.rpc("qg_work_time", { p_world_id: worldId() });
  return Response.json(
    { demo: false, counts: tallies, workTime },
    { headers: { "cache-control": "private, no-store" } },
  );
}
