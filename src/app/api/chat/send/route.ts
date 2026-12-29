import { requireIdentity } from "../../../../../cursor/identity";
import { chatSendSchema } from "@/lib/types";
import { ingestKeyAuthorized } from "@/lib/server/auth";
import { getServiceClient, resolveWorldId } from "@/lib/server/supabase";
import { notifyAgent } from "@/lib/server/agent-webhook";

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

  const result = await notifyAgent(supabase, resolvedWorld, agentId, {
    agent_id: agentId,
    message: content,
    images: attachments ?? [],
    message_id: inserted?.id ?? null,
    reply_command: "chat-reply",
  });
  const messageId = inserted?.id ?? null;
  return Response.json({ ok: true, messageId, ...result });
}

export async function GET(request: Request) {
  if (!ingestKeyAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ ok: true });
}
