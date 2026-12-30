import { requireIdentity } from "../../../../../cursor/identity";
import { findHectorId } from "@/lib/server/hector";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (!supabaseConfigured()) return Response.json({ ok: true, demo: true });
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const hectorId = await findHectorId(supabase, worldId);
  if (!hectorId) return Response.json({ error: "agent_inconnu" }, { status: 503 });

  const { data, error } = await supabase
    .from("leo_messages")
    .insert({
      world_id: worldId,
      target_agent_id: hectorId,
      target: null,
      kind: "instruction",
      related_id: null,
      body: "Actualise la liste Ils attendent ta réponse (Slack, Discord, mail)",
    })
    .select("id")
    .single();
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });
  return Response.json({ ok: true, id: data?.id ?? null });
}
