import { randomUUID } from "node:crypto";
import { ATTACHMENT_PLACEHOLDER, CHAT_MAX_ATTACHMENTS, CHAT_MAX_BODY, CHAT_MAX_FILE_BYTES, composeBody } from "@/lib/chat";
import { GROK_BOT_ID } from "@/lib/ids";
import { notifyAgent } from "@/lib/server/agent-webhook";
import { UUID, agentInWorld, chatContext, storedSize } from "@/lib/server/chat";

/*
 * Message de Léo (texte et fichiers déjà envoyés par /api/leo/upload).
 * Écrit dans leo_messages (kind chat) pour que le relais le livre, puis, pour un agent,
 * en miroir dans agent_messages (role user, leo_message_id) pour le fil et le reste de l'app.
 */
export async function POST(request: Request) {
  const context = await chatContext(request);
  if (context instanceof Response) return context;

  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const agentId = typeof payload?.agentId === "string" ? payload.agentId : "";
  const text = typeof payload?.body === "string" ? payload.body.trim() : "";
  const rawIds = Array.isArray(payload?.attachmentIds) ? (payload.attachmentIds as unknown[]) : [];
  const ids = [...new Set(rawIds.filter((id): id is string => typeof id === "string" && UUID.test(id)))];
  if (!agentId || text.length > CHAT_MAX_BODY || ids.length !== rawIds.length || ids.length > CHAT_MAX_ATTACHMENTS) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }
  if (!text && ids.length === 0) return Response.json({ error: "message_vide" }, { status: 400 });
  if (context === "demo") return Response.json({ ok: true, demo: true });
  if (!(await agentInWorld(context, agentId))) return Response.json({ error: "agent_inconnu" }, { status: 404 });

  const { supabase, worldId } = context;
  const transcripts: string[] = [];
  const files: Array<{ name: string; mime: string; size: number }> = [];
  if (ids.length > 0) {
    const { data, error } = await supabase
      .from("chat_attachments")
      .select("id, storage_path, file_name, mime, transcript")
      .in("id", ids)
      .eq("world_id", worldId)
      .eq("thread_agent_id", agentId)
      .eq("uploader", "leo")
      .is("message_id", null);
    if (error || data?.length !== ids.length) return Response.json({ error: "piece_jointe_invalide" }, { status: 400 });
    for (const row of data) {
      const size = await storedSize(supabase, String(row.storage_path));
      if (size === null || size > CHAT_MAX_FILE_BYTES) return Response.json({ error: "upload_manquant" }, { status: 400 });
      await supabase.from("chat_attachments").update({ size_bytes: size }).eq("id", row.id);
      if (row.transcript) transcripts.push(String(row.transcript));
      files.push({ name: String(row.file_name), mime: String(row.mime), size });
    }
  }

  const body = composeBody(text, transcripts) || ATTACHMENT_PLACEHOLDER;
  const grok = agentId === GROK_BOT_ID;
  const messageId = randomUUID();
  // Rattachement avant l'insertion : le relais et le direct ne voient jamais le message sans ses fichiers.
  if (ids.length > 0) {
    const { error } = await supabase.from("chat_attachments").update({ message_id: messageId }).in("id", ids);
    if (error) return Response.json({ error: "write_failed" }, { status: 500 });
  }
  const { error: insertError } = await supabase.from("leo_messages").insert({
    id: messageId,
    world_id: worldId,
    target_agent_id: grok ? null : agentId,
    target: grok ? "grok-bot" : null,
    kind: "chat",
    related_id: null,
    body,
  });
  if (insertError) {
    if (ids.length > 0) await supabase.from("chat_attachments").update({ message_id: null }).in("id", ids);
    return Response.json({ error: "write_failed" }, { status: 500 });
  }
  if (grok) return Response.json({ ok: true, id: messageId, messageId });

  const { data: mirror } = await supabase
    .from("agent_messages")
    .insert({ world_id: worldId, agent_id: agentId, role: "user", content: body, source: "qg3d", leo_message_id: messageId })
    .select("id")
    .single();

  const result = await notifyAgent(supabase, worldId, agentId, {
    agent_id: agentId,
    message: body,
    images: [],
    files,
    message_id: messageId,
    reply_command: "chat-reply",
  });
  // Livré par webhook : le relais ne doit pas le livrer une seconde fois.
  if (result.delivered) {
    await supabase.from("leo_messages").update({ delivered_at: new Date().toISOString() }).eq("id", messageId);
  }

  return Response.json({ ok: true, id: mirror?.id ?? messageId, messageId, delivered: result.delivered });
}
