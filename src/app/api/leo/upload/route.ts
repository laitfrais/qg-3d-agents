import { randomUUID } from "node:crypto";
import { CHAT_BUCKET, CHAT_MAX_FILE_BYTES, cleanFileName, cleanMime, storageName } from "@/lib/chat";
import { GROK_BOT_ID } from "@/lib/ids";
import { agentInWorld, chatContext } from "@/lib/server/chat";

/*
 * Prépare l'envoi d'un fichier : crée la ligne chat_attachments (pas encore rattachée) et une URL
 * d'upload signée. Le navigateur envoie les octets directement au Storage, sans passer par
 * la fonction serveur (dont le corps de requête est limité chez l'hébergeur).
 */
export async function POST(request: Request) {
  const context = await chatContext(request);
  if (context instanceof Response) return context;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const agentId = typeof body?.agentId === "string" ? body.agentId : "";
  const size = typeof body?.size === "number" ? body.size : -1;
  if (!body || !agentId || !Number.isInteger(size) || size < 0) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }
  if (size > CHAT_MAX_FILE_BYTES) return Response.json({ error: "fichier_trop_gros" }, { status: 413 });
  if (context === "demo") return Response.json({ error: "demo" }, { status: 409 });
  if (!(await agentInWorld(context, agentId))) return Response.json({ error: "agent_inconnu" }, { status: 404 });

  const { supabase, worldId } = context;
  const id = randomUUID();
  const name = cleanFileName(body.name);
  const path = `${worldId}/${agentId}/${id}-${storageName(name)}`;
  const duration = typeof body.durationMs === "number" && body.durationMs >= 0 && body.durationMs < 36e5 ? Math.round(body.durationMs) : null;
  const transcript = typeof body.transcript === "string" && body.transcript.trim() ? body.transcript.trim().slice(0, 4000) : null;

  const { data: signed, error: signError } = await supabase.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (signError || !signed) return Response.json({ error: "stockage_indisponible" }, { status: 503 });

  const { error } = await supabase.from("chat_attachments").insert({
    id,
    world_id: worldId,
    message_table: "leo_messages",
    message_id: null,
    thread_agent_id: agentId === GROK_BOT_ID ? GROK_BOT_ID : agentId,
    uploader: "leo",
    storage_path: path,
    file_name: name,
    mime: cleanMime(body.mime),
    size_bytes: size,
    duration_ms: duration,
    transcript,
  });
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });

  return Response.json({ ok: true, id, signedUrl: signed.signedUrl }, { headers: { "cache-control": "no-store" } });
}
