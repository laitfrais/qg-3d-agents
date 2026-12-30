import { requireIdentity } from "../../../cursor/identity";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_BUCKET, type ThreadAttachment, type ThreadMessage } from "@/lib/chat";
import { GROK_BOT_ID } from "@/lib/ids";
import { IMPORT_DUPLICATE_WINDOW_MS, normalizeImportBody } from "@/lib/ingest-validate";
import { isInternalSignal } from "@/lib/signals";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "./supabase";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ChatContext = { supabase: SupabaseClient; worldId: string };

/** Identité puis accès service. "demo" : pas de clé service, rien n'est écrit. */
export async function chatContext(request: Request): Promise<Response | "demo" | ChatContext> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (!supabaseConfigured()) return "demo";
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });
  return { supabase, worldId };
}

export async function agentInWorld({ supabase, worldId }: ChatContext, agentId: string): Promise<boolean> {
  if (!UUID.test(agentId)) return false;
  const { data } = await supabase.from("agents").select("id").eq("id", agentId).eq("world_id", worldId).maybeSingle();
  return Boolean(data);
}

type Row = Record<string, unknown>;

type Entry = ThreadMessage & { key: string; imported: boolean };

/**
 * L'import écarte les messages déjà passés par le QG ; ceci couvre l'ordre inverse
 * (import d'abord, chat_reply ensuite). Rien n'est supprimé en base.
 */
function withoutImportedTwins(entries: Entry[]): Entry[] {
  const natives = entries.filter((entry) => !entry.imported);
  return entries.filter((entry) => {
    if (!entry.imported) return true;
    const time = Date.parse(entry.createdAt);
    const twin = natives.findIndex(
      (native) =>
        native.from === entry.from &&
        Math.abs(Date.parse(native.createdAt) - time) <= IMPORT_DUPLICATE_WINDOW_MS &&
        (entry.attachments.length === 0 || native.attachments.length > 0) &&
        normalizeImportBody(native.body) === normalizeImportBody(entry.body),
    );
    if (twin < 0) return true;
    natives.splice(twin, 1);
    return false;
  });
}

const LIMIT = 200;

function toAttachment(row: Row): ThreadAttachment {
  return {
    id: String(row.id),
    name: String(row.file_name),
    mime: String(row.mime),
    size: Number(row.size_bytes),
    durationMs: row.duration_ms == null ? null : Number(row.duration_ms),
    transcript: row.transcript ? String(row.transcript) : null,
    url: `/api/leo/attachment/${String(row.id)}`,
  };
}

/** Anciennes pièces jointes (URL publiques) stockées dans agent_messages.attachments. */
function legacyAttachments(value: unknown): ThreadAttachment[] {
  if (!Array.isArray(value)) return [];
  return (value as Row[])
    .filter((item) => typeof item?.url === "string" && /^https?:\/\//.test(item.url as string))
    .map((item) => ({
      id: String(item.url),
      name: String(item.name ?? "fichier"),
      mime: String(item.mime ?? "application/octet-stream"),
      size: null,
      durationMs: null,
      transcript: null,
      url: String(item.url),
    }));
}

/**
 * Fil d'un agent = ses lignes agent_messages, plus les leo_messages qui le visent et n'ont pas
 * de miroir (réponses au bureau, consignes vocales). agent_messages.leo_message_id évite les doublons.
 * Fil Grok Bot = leo_messages target 'grok-bot'.
 */
export async function loadThread({ supabase, worldId }: ChatContext, agentId: string): Promise<ThreadMessage[] | null> {
  const grok = agentId === GROK_BOT_ID;
  const leoQuery = supabase.from("leo_messages").select("*").eq("world_id", worldId);
  const [leoRes, agentRes] = await Promise.all([
    (grok ? leoQuery.eq("target", "grok-bot") : leoQuery.eq("target_agent_id", agentId).in("kind", ["chat", "answer", "instruction"]))
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    grok
      ? Promise.resolve({ data: [] as Row[], error: null })
      : supabase
          .from("agent_messages")
          .select("*")
          .eq("world_id", worldId)
          .eq("agent_id", agentId)
          .order("created_at", { ascending: false })
          .limit(LIMIT),
  ]);
  if (leoRes.error || agentRes.error) return null;

  const leoRows = (leoRes.data ?? []) as Row[];
  const agentRows = (agentRes.data ?? []) as Row[];
  const leoById = new Map(leoRows.map((row) => [String(row.id), row]));
  const mirrored = new Set(agentRows.map((row) => String(row.leo_message_id ?? "")).filter(Boolean));

  const entries: Entry[] = [];
  for (const row of agentRows) {
    // Signaux internes de la scène : jamais affichés dans le fil.
    if (isInternalSignal(String(row.content ?? ""))) continue;
    const leoId = row.leo_message_id ? String(row.leo_message_id) : "";
    const leo = leoId ? leoById.get(leoId) : undefined;
    entries.push({
      key: leoId ? `leo_messages:${leoId}` : `agent_messages:${String(row.id)}`,
      id: String(row.id),
      from: row.role === "user" ? "leo" : "agent",
      body: String(row.content ?? ""),
      createdAt: String(row.created_at),
      deliveredAt: leo?.delivered_at ? String(leo.delivered_at) : null,
      attachments: legacyAttachments(row.attachments),
      imported: row.imported === true,
    });
  }
  for (const row of leoRows) {
    const id = String(row.id);
    if (mirrored.has(id)) continue;
    const reply = row.kind === "grok_reply";
    entries.push({
      key: `leo_messages:${id}`,
      id,
      from: reply ? "agent" : "leo",
      body: String(row.body ?? ""),
      createdAt: String(row.created_at),
      deliveredAt: !reply && row.delivered_at ? String(row.delivered_at) : null,
      attachments: [],
      imported: row.imported === true,
    });
  }

  const ids = entries.map((entry) => entry.key.split(":")[1]);
  if (ids.length > 0) {
    // Par lots : la liste d'identifiants passe dans l'URL. Table absente (migration non appliquée) : fil sans fichiers.
    const byMessage = new Map<string, ThreadAttachment[]>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await supabase
        .from("chat_attachments")
        .select("*")
        .eq("world_id", worldId)
        .in("message_id", ids.slice(i, i + 100))
        .order("created_at", { ascending: true });
      for (const row of (data ?? []) as Row[]) {
        const key = `${String(row.message_table)}:${String(row.message_id)}`;
        byMessage.set(key, [...(byMessage.get(key) ?? []), toAttachment(row)]);
      }
    }
    for (const entry of entries) entry.attachments = [...entry.attachments, ...(byMessage.get(entry.key) ?? [])];
  }

  return withoutImportedTwins(entries.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)))
    .slice(-LIMIT)
    .map((entry) => ({
      id: entry.id,
      from: entry.from,
      body: entry.body,
      createdAt: entry.createdAt,
      deliveredAt: entry.deliveredAt,
      attachments: entry.attachments,
    }));
}

/** Taille réelle de l'objet envoyé par URL signée, ou null s'il n'existe pas. */
export async function storedSize(supabase: SupabaseClient, path: string): Promise<number | null> {
  const { data, error } = await supabase.storage.from(CHAT_BUCKET).info(path);
  if (error || !data) return null;
  return Number(data.size ?? 0);
}
