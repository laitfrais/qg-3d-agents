import { ingestKeyAuthorized } from "@/lib/server/auth";
import { getServiceClient, resolveWorldId } from "@/lib/server/supabase";
import { webhookTargetSafe } from "@/lib/server/webhook";

export async function POST(request: Request) {
  if (!ingestKeyAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as { agent_id?: string; url?: string } | null;
  if (!body?.agent_id || !body.url || !(await webhookTargetSafe(body.url))) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }
  const supabase = getServiceClient();
  const resolvedWorld = supabase ? await resolveWorldId(supabase) : "";
  if (!supabase || !resolvedWorld) {
    return Response.json({ ok: true, demo: true });
  }
  const { error } = await supabase.from("agent_webhooks").upsert({
    world_id: resolvedWorld,
    agent_id: body.agent_id,
    url: body.url,
    updated_at: new Date().toISOString(),
  });
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });
  return Response.json({ ok: true });
}
