import {
  applyReplyRequest,
  checkReplyRequest,
  formatReplyMessage,
  mapInboxRow,
  type ReplyRequest,
} from "../inbox";
import { sensitive } from "../ingest-validate";
import { findHectorId } from "./hector";
import type { getServiceClient } from "./supabase";

export type ReplyResult = { status: number; body: Record<string, unknown> };

const refuse = (status: number, error: string): ReplyResult => ({ status, body: { error } });

/**
 * Enregistre une demande de génération, de révision ou d'envoi et la confie à Hector.
 * L'application n'envoie rien elle-même : le relais lit la ligne leo_messages.
 */
export async function requestInboxReply(
  supabase: NonNullable<ReturnType<typeof getServiceClient>>,
  worldId: string,
  itemId: string,
  request: ReplyRequest,
  now = Date.now(),
): Promise<ReplyResult> {
  const { data: row, error: readError } = await supabase
    .from("inbox_items")
    .select("*")
    .eq("world_id", worldId)
    .eq("id", itemId)
    .maybeSingle();
  if (readError) return refuse(500, "read_failed");
  if (!row) return refuse(404, "introuvable");
  const item = mapInboxRow(row);

  const blocked = checkReplyRequest(item, request, now);
  if (blocked) return refuse(blocked === "texte_invalide" || blocked === "consigne_invalide" ? 400 : 409, blocked);
  if (sensitive(request.text ?? "") || sensitive(request.instruction ?? "")) return refuse(400, "donnee_sensible");

  const hectorId = await findHectorId(supabase, worldId);
  if (!hectorId) return refuse(503, "agent_inconnu");

  const next = applyReplyRequest(item, request, now);
  const stamp = new Date(now).toISOString();
  // La garde sur l'état lu fait échouer la seconde de deux demandes simultanées.
  let lock = supabase
    .from("inbox_items")
    .update({
      reply_draft: next.replyDraft,
      reply_status: next.replyStatus,
      reply_error: null,
      reply_requested_at: next.replyRequestedAt,
      reply_validated_at: request.action === "approve" ? stamp : null,
      updated_at: stamp,
    })
    .eq("world_id", worldId)
    .eq("id", itemId)
    .eq("reply_revision", item.replyRevision)
    .eq("reply_status", item.replyStatus)
    .eq("needs_reply", true);
  // Un échec d'envoi, ou un nouveau message, peut revenir alors que la discussion est déjà marquée répondue.
  if (item.status !== "answered") lock = lock.neq("status", "answered");
  lock = row.reply_requested_at
    ? lock.eq("reply_requested_at", row.reply_requested_at)
    : lock.is("reply_requested_at", null);
  const { data: locked, error: lockError } = await lock.select("id");
  if (lockError) return refuse(500, "write_failed");
  if (!locked?.length) return refuse(409, "conflit");

  const { data, error } = await supabase
    .from("leo_messages")
    .insert({
      world_id: worldId,
      target_agent_id: hectorId,
      target: null,
      kind: "instruction",
      related_id: itemId,
      body: formatReplyMessage(item, request),
    })
    .select("id")
    .single();
  if (error) {
    // Rien ne partira : l'élément reprend son état pour que Léo puisse réessayer.
    await supabase
      .from("inbox_items")
      .update({
        reply_draft: row.reply_draft ?? null,
        reply_status: item.replyStatus,
        reply_error: row.reply_error ?? null,
        reply_requested_at: row.reply_requested_at ?? null,
        reply_validated_at: row.reply_validated_at ?? null,
      })
      .eq("id", itemId)
      .eq("reply_revision", item.replyRevision)
      .eq("reply_status", next.replyStatus);
    return refuse(500, "write_failed");
  }
  return { status: 200, body: { ok: true, id: data?.id ?? null } };
}
