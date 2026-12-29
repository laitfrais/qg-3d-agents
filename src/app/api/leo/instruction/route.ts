import { requireIdentity } from "../../../../../cursor/identity";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const agentId = typeof body?.agentId === "string" ? body.agentId.trim() : "";
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!agentId || !text || text.length > 4000) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  if (!supabaseConfigured()) return Response.json({ ok: true, demo: true });
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const { data, error } = await supabase
    .from("leo_messages")
    .insert({
      world_id: worldId,
      target_agent_id: agentId,
      target: null,
      kind: "instruction",
      related_id: null,
      body: text,
    })
    .select("id")
    .single();
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });
  return Response.json({ ok: true, id: data?.id ?? null });
}
