import { requireIdentity } from "../../../../cursor/identity";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";
import { SEED_WORLD } from "@/lib/seed-world";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (!supabaseConfigured()) {
    const counts: Record<string, number> = {};
    for (const state of SEED_WORLD.states) {
      counts[state.status] = (counts[state.status] ?? 0) + 1;
    }
    return Response.json(
      { demo: true, counts, workTime: null },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const { data: counts, error } = await supabase.from("agent_state").select("status").eq("world_id", worldId);
  if (error) return Response.json({ error: "lecture_impossible" }, { status: 503 });
  const tallies: Record<string, number> = {};
  for (const row of counts ?? []) {
    const status = String(row.status);
    tallies[status] = (tallies[status] ?? 0) + 1;
  }
  const { data: workTime } = await supabase.rpc("qg_work_time", { p_world_id: worldId });
  return Response.json(
    { demo: false, counts: tallies, workTime },
    { headers: { "cache-control": "private, no-store" } },
  );
}
