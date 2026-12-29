import { requireIdentity } from "../../../../../cursor/identity";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

const STATUSES = new Set(["approved", "rejected", "changes_requested"]);

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const status = typeof body?.status === "string" ? body.status.trim() : "";
  const comment = typeof body?.comment === "string" ? body.comment.trim().slice(0, 500) : "";
  if (!id || !STATUSES.has(status)) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  if (!supabaseConfigured()) return Response.json({ ok: true, demo: true });
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const { data: current } = await supabase
    .from("validations")
    .select("id, agent_id, status")
    .eq("id", id)
    .eq("world_id", worldId)
    .maybeSingle();
  if (!current || current.status !== "pending") {
    return Response.json({ error: "dossier_introuvable" }, { status: 404 });
  }

  const decidedAt = new Date().toISOString();
  const { error } = await supabase
    .from("validations")
    .update({ status, leo_comment: comment, decided_at: decidedAt })
    .eq("id", id)
    .eq("world_id", worldId);
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });

  await supabase.from("leo_messages").insert({
    world_id: worldId,
    target_agent_id: current.agent_id,
    target: null,
    kind: "validation_decision",
    related_id: id,
    body: comment || status,
  });
  return Response.json({ ok: true });
}
