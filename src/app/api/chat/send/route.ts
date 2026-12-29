import { requireIdentity } from "../../../../../cursor/identity";
import { chatSendSchema } from "@/lib/types";
import { ingestKeyAuthorized } from "@/lib/server/auth";
import { getServiceClient, resolveWorldId } from "@/lib/server/supabase";
import { deliverWebhook, webhookTargetSafe } from "@/lib/server/webhook";

const lastSent = new Map<string, number>();

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const parsed = chatSendSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }
  const { agentId, content, attachments } = parsed.data;
  if (!content.trim() && (!attachments || attachments.length === 0)) {
    return Response.json({ error: "message_vide" }, { status: 400 });
  }

  const now = Date.now();
  const previous = lastSent.get(agentId) ?? 0;
  if (now - previous < 1000) {
    return Response.json({ error: "trop_rapide" }, { status: 429 });
  }
  lastSent.set(agentId, now);

  const supabase = getServiceClient();
  if (!supabase) {
    return Response.json({ ok: true, demo: true, delivered: false });
  }
  const resolvedWorld = await resolveWorldId(supabase);
  if (!resolvedWorld) {
    return Response.json({ error: "monde_introuvable" }, { status: 503 });
  }

  const { data: inserted, error: insertError } = await supabase
    .from("agent_messages")
    .insert({
      world_id: resolvedWorld,
      agent_id: agentId,
      role: "user",
      content,
      source: "qg3d",
      attachments: attachments ?? [],
    })
    .select("id")
    .single();
  if (insertError) {
    return Response.json({ error: "write_failed" }, { status: 500 });
  }

  let webhook = process.env.WEBHOOK_FALLBACK_URL?.trim() ?? "";
  const { data } = await supabase
    .from("agent_webhooks")
    .select("url")
    .eq("world_id", resolvedWorld)
    .eq("agent_id", agentId)
    .maybeSingle();
  if (data?.url) webhook = String(data.url);

  if (!webhook || !(await webhookTargetSafe(webhook))) {
    return Response.json({ ok: true, delivered: false, messageId: inserted?.id ?? null });
  }

  const payload = {
    agent_id: agentId,
    message: content,
    images: attachments ?? [],
    message_id: inserted?.id ?? null,
    reply_command: "chat-reply",
  };
  const direct = await deliverWebhook(webhook, payload);
  if (direct === "timeout") {
    return Response.json({ ok: true, delivered: false, reason: "timeout" });
  }
  if (direct !== "ok") {
    const fallback = process.env.WEBHOOK_FALLBACK_URL?.trim() ?? "";
    if (fallback && fallback !== webhook && (await webhookTargetSafe(fallback))) {
      const relay = await deliverWebhook(fallback, payload);
      return Response.json({ ok: true, delivered: relay === "ok", fallback: true });
    }
  }
  return Response.json({ ok: true, delivered: direct === "ok" });
}

export async function GET(request: Request) {
  if (!ingestKeyAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ ok: true });
}
