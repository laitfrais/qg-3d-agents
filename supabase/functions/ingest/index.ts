// Edge Function d'ingestion du QG 3D.
// Auth : Bearer token par agent, comparé au hash. Déploiement : supabase functions deploy ingest
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const STATUS_FROM_LABEL: Record<string, string> = {
  Disponible: "waiting_work",
  "En cours": "working",
  "Attend ta validation": "needs_input",
  Bloqué: "error",
  Terminé: "done",
  "En pause": "on_break",
  Absent: "offline",
};

const ALLOWED_KEYS = new Set(["agent", "status", "summary", "link", "idempotency_key", "question", "type"]);
const VALIDATION_KEYS = new Set(["type", "agent", "title", "summary", "link", "kind", "idempotency_key"]);
const KINDS = new Set(["mail", "facture", "document", "autre"]);
const FORBIDDEN_KEY =
  /(student|eleve|élève|grade|note|iban|bank|banque|rib|bic|salary|salaire|password|secret|token|card|carte|ssn|email|telephone|phone)/i;
const SENSITIVE_TEXT = [
  /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\b(?:iban|rib|bic|mot de passe|password)\b/i,
  /\b(?:note|moyenne)\b.{0,40}\d{1,2}(?:[.,]\d+)?\s*\/\s*20\b/i,
  /\b(?:élève|eleve|étudiant|etudiant)\b.{0,40}\b(?:note|moyenne|\d{1,2}\s*\/\s*20)\b/i,
  /\b\d{1,2}(?:[.,]\d+)?\s*\/\s*20\b/,
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GROK_BOT_ID = "70db99e2-8381-45a5-8a2c-166aba0f54ec";
const HECTOR_ID = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const INBOX_WRITERS = new Set([HECTOR_ID, "70db99e2-8381-45a5-8a2c-166aba0f54ec"]);
const INBOX_TYPES = new Set(["inbox_upsert", "inbox_resolve", "inbox_sync"]);
const INBOX_KEYS: Record<string, Set<string>> = {
  inbox_upsert: new Set(["type", "items"]),
  inbox_resolve: new Set(["type", "external_keys"]),
  inbox_sync: new Set(["type", "source", "pending_keys"]),
};
const INBOX_ITEM_KEYS = new Set([
  "source",
  "external_key",
  "person_name",
  "avatar_url",
  "subject",
  "permalink",
  "received_at",
]);
const INBOX_SOURCES = new Set(["slack", "discord", "mail", "whatsapp", "autre"]);
const EXTERNAL_KEY = /^[A-Za-z0-9._:\/#@=+-]{1,200}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;
const INBOX_MAX_ITEMS = 100;
const INBOX_MAX_KEYS = 500;
// Chat permalinks carry long numeric ids (Discord snowflakes) that look like card numbers.
const CHAT_HOSTS = /(^|\.)(discord\.com|discordapp\.com|discordapp\.net|slack\.com|slack-edge\.com)$/;
// Gmail thread ids, only in their known shapes: thread-f:<digits>, or 16 hex characters ending the fragment.
const GMAIL_IDS = /(thread|msg)-[af](:|%3A)r?-?\d{15,22}|(?<=#[^?]*\/)1[0-9a-f]{15}$/gi;

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sensitive(value: string): boolean {
  return SENSITIVE_TEXT.some((pattern) => pattern.test(value));
}

function parseLink(value: unknown): { ok: true; link: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, link: null };
  if (typeof value !== "string" || value.trim().length > 500) return { ok: false, error: "lien_invalide" };
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { ok: false, error: "lien_invalide" };
    if (sensitive(parsed.toString())) return { ok: false, error: "donnee_sensible" };
    return { ok: true, link: parsed.toString() };
  } catch {
    return { ok: false, error: "lien_invalide" };
  }
}

function parseIdempotency(value: unknown): { ok: true; key: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, key: null };
  if (typeof value !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(value)) return { ok: false, error: "idempotence_invalide" };
  return { ok: true, key: value };
}

type StatusReport = {
  agent: string;
  statusCode: string;
  summary: string;
  link: string | null;
  question: string | null;
  idempotencyKey: string | null;
};

function validateStatus(record: Record<string, unknown>): { ok: true; report: StatusReport } | { ok: false; error: string } {
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  const agent = typeof record.agent === "string" ? record.agent.trim() : "";
  if (!UUID.test(agent)) return { ok: false, error: "agent_invalide" };
  const status = typeof record.status === "string" ? record.status.trim() : "";
  const statusCode = STATUS_FROM_LABEL[status];
  if (!statusCode) return { ok: false, error: "statut_invalide" };
  const summary = typeof record.summary === "string" ? record.summary.trim() : "";
  if (!summary || summary.length > 280) return { ok: false, error: "resume_invalide" };
  if (sensitive(summary)) return { ok: false, error: "donnee_sensible" };
  const link = parseLink(record.link);
  if (!link.ok) return link;
  let question: string | null = null;
  if (record.question != null && record.question !== "") {
    if (typeof record.question !== "string") return { ok: false, error: "question_invalide" };
    question = record.question.trim();
    if (!question || question.length > 500) return { ok: false, error: "question_invalide" };
    if (sensitive(question)) return { ok: false, error: "donnee_sensible" };
  }
  const idem = parseIdempotency(record.idempotency_key);
  if (!idem.ok) return idem;
  return { ok: true, report: { agent, statusCode, summary, link: link.link, question, idempotencyKey: idem.key } };
}

type InboxEntry = {
  source: string;
  external_key: string;
  person_name: string;
  avatar_url: string | null;
  subject: string;
  permalink: string | null;
  received_at: string;
};

type InboxCommand =
  | { type: "inbox_upsert"; items: InboxEntry[] }
  | { type: "inbox_resolve"; externalKeys: string[] }
  | { type: "inbox_sync"; source: string; pendingKeys: string[] };

function parseInboxUrl(value: unknown): { ok: true; link: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, link: null };
  if (typeof value !== "string" || value.trim().length > 500) return { ok: false, error: "lien_invalide" };
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { ok: false, error: "lien_invalide" };
    if (parsed.username || parsed.password) return { ok: false, error: "lien_invalide" };
    let checked = parsed.toString();
    if (CHAT_HOSTS.test(parsed.hostname)) checked = checked.replace(/\/\d{15,22}(?=[\/?#.]|$)/g, "/id");
    if (parsed.hostname === "mail.google.com") checked = checked.replace(GMAIL_IDS, "id");
    if (sensitive(checked)) return { ok: false, error: "donnee_sensible" };
    return { ok: true, link: parsed.toString() };
  } catch {
    return { ok: false, error: "lien_invalide" };
  }
}

function parseKeys(value: unknown, allowEmpty: boolean): string[] | null {
  if (!Array.isArray(value) || value.length > INBOX_MAX_KEYS || (!allowEmpty && value.length === 0)) return null;
  if (!value.every((key) => typeof key === "string" && EXTERNAL_KEY.test(key))) return null;
  return [...new Set(value as string[])];
}

function parseInboxEntry(value: unknown): { ok: true; entry: InboxEntry } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "element_invalide" };
  const item = value as Record<string, unknown>;
  for (const key of Object.keys(item)) {
    if (!INBOX_ITEM_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  const source = typeof item.source === "string" ? item.source : "";
  if (!INBOX_SOURCES.has(source)) return { ok: false, error: "source_invalide" };
  const externalKey = typeof item.external_key === "string" ? item.external_key : "";
  if (!EXTERNAL_KEY.test(externalKey)) return { ok: false, error: "cle_invalide" };
  const personName = typeof item.person_name === "string" ? item.person_name.trim() : "";
  if (!personName || [...personName].length > 80) return { ok: false, error: "nom_invalide" };
  const subject = typeof item.subject === "string" ? item.subject.replace(/\s+/g, " ").trim() : "";
  if (!subject || [...subject].length > 80) return { ok: false, error: "sujet_invalide" };
  if (sensitive(personName) || sensitive(subject)) return { ok: false, error: "donnee_sensible" };
  const avatar = parseInboxUrl(item.avatar_url);
  if (!avatar.ok) return avatar;
  const permalink = parseInboxUrl(item.permalink);
  if (!permalink.ok) return permalink;
  const received = typeof item.received_at === "string" ? item.received_at : "";
  const time = Date.parse(received);
  if (!ISO_DATE.test(received) || !Number.isFinite(time)) return { ok: false, error: "date_invalide" };
  return {
    ok: true,
    entry: {
      source,
      external_key: externalKey,
      person_name: personName,
      avatar_url: avatar.link,
      subject,
      permalink: permalink.link,
      received_at: new Date(time).toISOString(),
    },
  };
}

function parseInbox(record: Record<string, unknown>): { ok: true; command: InboxCommand } | { ok: false; error: string } {
  const type = String(record.type ?? "");
  if (!INBOX_TYPES.has(type)) return { ok: false, error: "type_invalide" };
  for (const key of Object.keys(record)) {
    if (!INBOX_KEYS[type].has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  if (type === "inbox_resolve") {
    const externalKeys = parseKeys(record.external_keys, false);
    return externalKeys ? { ok: true, command: { type, externalKeys } } : { ok: false, error: "cle_invalide" };
  }
  if (type === "inbox_sync") {
    const source = typeof record.source === "string" ? record.source : "";
    if (!INBOX_SOURCES.has(source)) return { ok: false, error: "source_invalide" };
    const pendingKeys = parseKeys(record.pending_keys, true);
    return pendingKeys
      ? { ok: true, command: { type, source, pendingKeys } }
      : { ok: false, error: "cle_invalide" };
  }
  const raw = record.items;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > INBOX_MAX_ITEMS) {
    return { ok: false, error: "liste_invalide" };
  }
  const items: InboxEntry[] = [];
  for (const value of raw) {
    const parsed = parseInboxEntry(value);
    if (!parsed.ok) return parsed;
    if (items.some((item) => item.external_key === parsed.entry.external_key)) {
      return { ok: false, error: "cle_dupliquee" };
    }
    items.push(parsed.entry);
  }
  return { ok: true, command: { type: "inbox_upsert", items } };
}

type Row = Record<string, unknown>;

/*
 * Upsert keeps Léo's choices: pinned and snooze are never written here.
 * An answered item only reopens when a newer message arrives (later received_at);
 * the same message sent again as « waiting » stays answered.
 */
async function applyInbox(
  // The client is untyped (no generated schema); ReturnType<typeof createClient> would reject every row.
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  worldId: string,
  command: InboxCommand,
  now: string,
): Promise<{ ok: boolean; count: number }> {
  const answered = { status: "answered", snooze_until: null, updated_at: now };
  const failed = { ok: false, count: 0 };

  if (command.type === "inbox_resolve") {
    const { data, error } = await supabase
      .from("inbox_items")
      .update(answered)
      .eq("world_id", worldId)
      .in("external_key", command.externalKeys)
      .neq("status", "answered")
      .select("id");
    return error ? failed : { ok: true, count: data?.length ?? 0 };
  }

  if (command.type === "inbox_sync") {
    // Filtered here rather than in the query: keys may contain any allowed punctuation.
    const { data: open, error } = await supabase
      .from("inbox_items")
      .select("id, external_key")
      .eq("world_id", worldId)
      .eq("source", command.source)
      .in("status", ["pending", "snoozed"])
      .limit(1000);
    if (error) return failed;
    const waiting = new Set(command.pendingKeys);
    const ids = ((open ?? []) as Row[]).filter((row) => !waiting.has(String(row.external_key))).map((row) => row.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error: writeError } = await supabase.from("inbox_items").update(answered).in("id", ids.slice(i, i + 100));
      if (writeError) return failed;
    }
    return { ok: true, count: ids.length };
  }

  const keys = command.items.map((item) => item.external_key);
  const { data: existing, error: readError } = await supabase
    .from("inbox_items")
    .select("external_key, status, received_at, avatar_url, permalink")
    .eq("world_id", worldId)
    .in("external_key", keys);
  if (readError) return failed;
  const known = new Map(((existing ?? []) as Row[]).map((row) => [String(row.external_key), row]));
  const reopen: string[] = [];
  const rows = command.items.map((item) => {
    const old = known.get(item.external_key);
    let receivedAt = item.received_at;
    if (old?.status === "answered") {
      if (Date.parse(item.received_at) > Date.parse(String(old.received_at))) reopen.push(item.external_key);
      else receivedAt = String(old.received_at);
    }
    return {
      ...item,
      world_id: worldId,
      avatar_url: item.avatar_url ?? old?.avatar_url ?? null,
      permalink: item.permalink ?? old?.permalink ?? null,
      received_at: receivedAt,
      updated_at: now,
    };
  });
  const { error } = await supabase.from("inbox_items").upsert(rows, { onConflict: "world_id,external_key" });
  if (error) return failed;
  if (reopen.length > 0) {
    const { error: reopenError } = await supabase
      .from("inbox_items")
      .update({ status: "pending", snooze_until: null })
      .eq("world_id", worldId)
      .in("external_key", reopen)
      .eq("status", "answered");
    if (reopenError) return failed;
  }
  return { ok: true, count: rows.length };
}

/* --- Chat : réponses avec pièces jointes --- */

const CHAT_BUCKET = "qg-chat";
const CHAT_MAX_FILE_BYTES = 25 * 1024 * 1024;
const CHAT_MAX_ATTACHMENTS = 10;
const CHAT_MAX_BODY = 4000;
const ATTACHMENT_PLACEHOLDER = "[pièce jointe]";

// Copie des règles de src/lib/chat.ts et src/lib/ingest-validate.ts : à garder identiques.
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,80}$/;

/** Retire les paramètres (« ;codecs=opus ») ; tout type inconnu devient un flux binaire. */
function cleanMime(value: unknown): string {
  const mime = typeof value === "string" ? value.split(";")[0].trim().toLowerCase() : "";
  return MIME.test(mime) ? mime : "application/octet-stream";
}

/** Nom affiché : sans chemin ni caractères de contrôle, 180 caractères max. */
function cleanFileName(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const base = (raw.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/^\.+/, "")
    .trim();
  if (!base) return "fichier";
  if (base.length <= 180) return base;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && base.length - dot <= 16 ? base.slice(dot) : "";
  return base.slice(0, 180 - ext.length) + ext;
}

/** Nom sûr pour le chemin Storage (ASCII). */
function storageName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[._]+/, "");
  return ascii.slice(-100) || "fichier";
}

const CHAT_KEYS: Record<string, Set<string>> = {
  chat_reply: new Set(["type", "body", "attachments", "attachment_ids", "duration_ms", "transcript"]),
  grok_reply: new Set(["type", "in_reply_to", "body", "attachments", "attachment_ids", "duration_ms", "transcript"]),
  chat_upload_url: new Set(["type", "name", "mime", "size"]),
  chat_attachments_get: new Set(["type", "message_id"]),
};
const CHAT_FILE_KEYS = new Set(["name", "mime", "data_base64"]);
const CHAT_READERS = new Set([HECTOR_ID, "70db99e2-8381-45a5-8a2c-166aba0f54ec"]);
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** Requête entière, puis total décodé des fichiers en base64 ; au-delà : chat_upload_url. */
const INGEST_MAX_REQUEST_BYTES = 6 * 1024 * 1024;
const CHAT_MAX_INLINE_BYTES = 4 * 1024 * 1024;

type ChatInlineFile = { name: string; mime: string; data: string; size: number };

type ChatContent = {
  body: string;
  files: ChatInlineFile[];
  attachmentIds: string[];
  durationMs: number | null;
  transcript: string | null;
};

type IngestGrokReply = ChatContent & { inReplyTo: string };

type Checked<T> = { ok: true; report: T } | { ok: false; error: string };

function chatRecord(body: unknown, type: string): Checked<Record<string, unknown>> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!CHAT_KEYS[type].has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  if (record.type !== undefined && record.type !== type) return { ok: false, error: "type_invalide" };
  return { ok: true, report: record };
}

function parseInlineFile(value: unknown): Checked<ChatInlineFile> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "fichier_invalide" };
  const item = value as Record<string, unknown>;
  for (const key of Object.keys(item)) {
    if (!CHAT_FILE_KEYS.has(key)) return { ok: false, error: "champ_interdit" };
  }
  if (typeof item.name !== "string" || !item.name.trim()) return { ok: false, error: "nom_invalide" };
  const data = typeof item.data_base64 === "string" ? item.data_base64 : "";
  if (data.length > INGEST_MAX_REQUEST_BYTES) return { ok: false, error: "fichier_trop_gros" };
  if (data.length % 4 !== 0 || !BASE64.test(data)) return { ok: false, error: "base64_invalide" };
  const size = (data.length / 4) * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  return { ok: true, report: { name: cleanFileName(item.name), mime: cleanMime(item.mime), data, size } };
}

/** Partie commune à chat_reply et grok_reply : texte et/ou fichiers. */
function parseChatContent(record: Record<string, unknown>): Checked<ChatContent> {
  if (record.body != null && typeof record.body !== "string") return { ok: false, error: "corps_invalide" };
  const body = typeof record.body === "string" ? record.body.trim() : "";
  if (body.length > CHAT_MAX_BODY) return { ok: false, error: "corps_invalide" };
  const rawFiles = record.attachments ?? [];
  const rawIds = record.attachment_ids ?? [];
  if (!Array.isArray(rawFiles) || !Array.isArray(rawIds) || rawFiles.length + rawIds.length > CHAT_MAX_ATTACHMENTS) {
    return { ok: false, error: "liste_invalide" };
  }
  if (!rawIds.every((id) => typeof id === "string" && UUID.test(id)) || new Set(rawIds).size !== rawIds.length) {
    return { ok: false, error: "piece_jointe_invalide" };
  }
  const files: ChatInlineFile[] = [];
  for (const value of rawFiles) {
    const parsed = parseInlineFile(value);
    if (!parsed.ok) return parsed;
    files.push(parsed.report);
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > CHAT_MAX_INLINE_BYTES) return { ok: false, error: "fichier_trop_gros" };
  if (!body && files.length === 0 && rawIds.length === 0) return { ok: false, error: "corps_invalide" };
  let durationMs: number | null = null;
  if (record.duration_ms != null) {
    const value = record.duration_ms;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= 3_600_000) {
      return { ok: false, error: "duree_invalide" };
    }
    durationMs = value;
  }
  let transcript: string | null = null;
  if (record.transcript != null && record.transcript !== "") {
    if (typeof record.transcript !== "string" || record.transcript.trim().length > CHAT_MAX_BODY) {
      return { ok: false, error: "transcription_invalide" };
    }
    transcript = record.transcript.trim() || null;
  }
  if (sensitive(body) || (transcript && sensitive(transcript))) return { ok: false, error: "donnee_sensible" };
  return { ok: true, report: { body, files, attachmentIds: rawIds as string[], durationMs, transcript } };
}

function validateChatReplyPayload(body: unknown): Checked<ChatContent> {
  const record = chatRecord(body, "chat_reply");
  return record.ok ? parseChatContent(record.report) : record;
}

function validateGrokReplyPayload(body: unknown): Checked<IngestGrokReply> {
  const record = chatRecord(body, "grok_reply");
  if (!record.ok) return record;
  const inReplyTo = typeof record.report.in_reply_to === "string" ? record.report.in_reply_to.trim() : "";
  if (!UUID.test(inReplyTo)) return { ok: false, error: "reponse_invalide" };
  const content = parseChatContent(record.report);
  return content.ok ? { ok: true, report: { inReplyTo, ...content.report } } : content;
}

function validateChatUploadPayload(body: unknown): Checked<{ name: string; mime: string; size: number }> {
  const record = chatRecord(body, "chat_upload_url");
  if (!record.ok) return record;
  const { name, mime, size } = record.report;
  if (typeof name !== "string" || !name.trim() || name.length > 500) return { ok: false, error: "nom_invalide" };
  if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) return { ok: false, error: "taille_invalide" };
  if (size > CHAT_MAX_FILE_BYTES) return { ok: false, error: "fichier_trop_gros" };
  return { ok: true, report: { name: cleanFileName(name), mime: cleanMime(mime), size } };
}

function validateChatAttachmentsGetPayload(body: unknown): Checked<{ messageId: string }> {
  const record = chatRecord(body, "chat_attachments_get");
  if (!record.ok) return record;
  const messageId = typeof record.report.message_id === "string" ? record.report.message_id.trim() : "";
  if (!UUID.test(messageId)) return { ok: false, error: "message_invalide" };
  return { ok: true, report: { messageId } };
}

/** Seuls Grok Bot (le relais) et Hector peuvent lire les fichiers d'un message. */
function canReadChatAttachments(agentKey: string): boolean {
  return CHAT_READERS.has(agentKey);
}

type ChatActor = { worldId: string; agentId: string; grok: boolean };

/*
 * Réponse d'un agent. Les lignes chat_attachments sont rattachées avant l'insertion du message :
 * le fil ne le reçoit jamais sans ses fichiers. Grok Bot écrit dans son fil (leo_messages grok_reply).
 */
async function postAgentMessage(
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  actor: ChatActor,
  content: ChatContent,
  inReplyTo: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const messageId = crypto.randomUUID();
  const table = actor.grok ? "leo_messages" : "agent_messages";
  const bucket = supabase.storage.from(CHAT_BUCKET);
  const inlineIds: string[] = [];
  const paths: string[] = [];
  let linked = false;
  const fail = async (error: string, status: number) => {
    if (linked) await supabase.from("chat_attachments").update({ message_id: null }).in("id", content.attachmentIds);
    if (inlineIds.length > 0) await supabase.from("chat_attachments").delete().in("id", inlineIds);
    if (paths.length > 0) await bucket.remove(paths);
    return { ok: false as const, error, status };
  };

  const referenced: Row[] = [];
  if (content.attachmentIds.length > 0) {
    const { data, error } = await supabase
      .from("chat_attachments")
      .select("id, storage_path, mime")
      .in("id", content.attachmentIds)
      .eq("world_id", actor.worldId)
      .eq("uploader", actor.agentId)
      .is("message_id", null);
    if (error || data?.length !== content.attachmentIds.length) return await fail("piece_jointe_invalide", 400);
    for (const row of data as Row[]) {
      const { data: info } = await bucket.info(String(row.storage_path));
      const size = Number(info?.size ?? -1);
      if (size < 0 || size > CHAT_MAX_FILE_BYTES) return await fail("upload_manquant", 400);
      referenced.push({ ...row, size });
    }
  }

  // La durée et la transcription décrivent le premier fichier audio.
  let audioPending = true;
  const audioFields = (mime: string) => {
    if (!audioPending || !mime.startsWith("audio/")) return {};
    audioPending = false;
    return { duration_ms: content.durationMs, transcript: content.transcript };
  };

  for (const file of content.files) {
    const id = crypto.randomUUID();
    const path = `${actor.worldId}/${actor.agentId}/${id}-${storageName(file.name)}`;
    const bytes = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0));
    const { error: uploadError } = await bucket.upload(path, bytes, { contentType: file.mime });
    if (uploadError) return await fail("write_failed", 500);
    paths.push(path);
    const { error } = await supabase.from("chat_attachments").insert({
      id,
      world_id: actor.worldId,
      message_table: table,
      message_id: messageId,
      thread_agent_id: actor.agentId,
      uploader: actor.agentId,
      storage_path: path,
      file_name: file.name,
      mime: file.mime,
      size_bytes: bytes.length,
      ...audioFields(file.mime),
    });
    if (error) return await fail("write_failed", 500);
    inlineIds.push(id);
  }

  for (const row of referenced) {
    linked = true;
    const { error } = await supabase
      .from("chat_attachments")
      .update({ message_table: table, message_id: messageId, size_bytes: row.size, ...audioFields(String(row.mime)) })
      .eq("id", row.id);
    if (error) return await fail("write_failed", 500);
  }

  const body = content.body || ATTACHMENT_PLACEHOLDER;
  const { error } = actor.grok
    ? await supabase.from("leo_messages").insert({
        id: messageId,
        world_id: actor.worldId,
        target_agent_id: null,
        target: "grok-bot",
        kind: "grok_reply",
        related_id: inReplyTo,
        body,
      })
    : await supabase.from("agent_messages").insert({
        id: messageId,
        world_id: actor.worldId,
        agent_id: actor.agentId,
        role: "assistant",
        content: body,
        source: "ingest",
      });
  if (error) return await fail("write_failed", 500);
  return { ok: true, id: messageId };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length < 16 || token.length > 200) return json({ error: "unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return json({ error: "misconfigured" }, 500);

  const supabase = createClient(supabaseUrl, serviceKey);
  const tokenHash = await sha256Hex(token);
  const { data: tokenRow } = await supabase
    .from("agent_tokens")
    .select("id, world_id, agent_id, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (!tokenRow || tokenRow.revoked_at) return json({ error: "unauthorized" }, 401);

  const now = Date.now();
  const { data: rate } = await supabase
    .from("ingest_rate")
    .select("window_start, hits")
    .eq("token_id", tokenRow.id)
    .maybeSingle();
  const windowStart = rate?.window_start ? new Date(String(rate.window_start)).getTime() : 0;
  const hits = rate && now - windowStart < RATE_WINDOW_MS ? Number(rate.hits) : 0;
  if (hits >= RATE_LIMIT) return json({ error: "rate_limited" }, 429);
  await supabase.from("ingest_rate").upsert({
    token_id: tokenRow.id,
    window_start: hits === 0 ? new Date(now).toISOString() : rate?.window_start,
    hits: hits + 1,
  });

  if (Number(request.headers.get("content-length") ?? 0) > INGEST_MAX_REQUEST_BYTES) {
    return json({ error: "requete_trop_grosse" }, 413);
  }
  const raw = await request.text();
  if (raw.length > INGEST_MAX_REQUEST_BYTES) return json({ error: "requete_trop_grosse" }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "payload_invalide" }, 400);
  const record = body as Record<string, unknown>;

  const { data: agent } = await supabase
    .from("agents")
    .select("id, external_id, active")
    .eq("id", tokenRow.agent_id)
    .eq("world_id", tokenRow.world_id)
    .maybeSingle();
  if (!agent || !agent.active) return json({ error: "agent_inconnu" }, 404);

  const observedAt = new Date().toISOString();

  const isGrok = agent.external_id === GROK_BOT_ID || agent.id === GROK_BOT_ID;
  const actor: ChatActor = { worldId: String(tokenRow.world_id), agentId: String(agent.id), grok: isGrok };
  const touchToken = () => supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);

  if (record.type === "grok_reply") {
    if (!isGrok) return json({ error: "agent_interdit" }, 403);
    const parsed = validateGrokReplyPayload(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const result = await postAgentMessage(supabase, actor, parsed.report, parsed.report.inReplyTo);
    if (!result.ok) return json({ error: result.error }, result.status);
    await touchToken();
    return json({ ok: true, id: result.id });
  }

  if (record.type === "chat_reply") {
    const parsed = validateChatReplyPayload(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const result = await postAgentMessage(supabase, actor, parsed.report, null);
    if (!result.ok) return json({ error: result.error }, result.status);
    await touchToken();
    return json({ ok: true, id: result.id });
  }

  if (record.type === "chat_upload_url") {
    const parsed = validateChatUploadPayload(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const { name, mime, size } = parsed.report;
    const id = crypto.randomUUID();
    const path = `${actor.worldId}/${actor.agentId}/${id}-${storageName(name)}`;
    const { data: signed, error: signError } = await supabase.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
    if (signError || !signed) return json({ error: "stockage_indisponible" }, 503);
    const { error } = await supabase.from("chat_attachments").insert({
      id,
      world_id: actor.worldId,
      message_table: actor.grok ? "leo_messages" : "agent_messages",
      message_id: null,
      thread_agent_id: actor.agentId,
      uploader: actor.agentId,
      storage_path: path,
      file_name: name,
      mime,
      size_bytes: size,
    });
    if (error) return json({ error: "write_failed" }, 500);
    await touchToken();
    return json({ ok: true, attachment_id: id, signed_url: signed.signedUrl, token: signed.token, path });
  }

  if (record.type === "chat_attachments_get") {
    if (!canReadChatAttachments(String(agent.external_id)) && !canReadChatAttachments(String(agent.id))) {
      return json({ error: "agent_interdit" }, 403);
    }
    const parsed = validateChatAttachmentsGetPayload(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    let messageId = parsed.report.messageId;
    let table = "leo_messages";
    const { data: leo } = await supabase
      .from("leo_messages")
      .select("id")
      .eq("id", messageId)
      .eq("world_id", actor.worldId)
      .maybeSingle();
    if (!leo) {
      const { data: row } = await supabase
        .from("agent_messages")
        .select("id, leo_message_id")
        .eq("id", messageId)
        .eq("world_id", actor.worldId)
        .maybeSingle();
      if (!row) return json({ error: "message_inconnu" }, 404);
      if (row.leo_message_id) messageId = String(row.leo_message_id);
      else table = "agent_messages";
    }
    const { data: rows, error } = await supabase
      .from("chat_attachments")
      .select("id, storage_path, file_name, mime, size_bytes, duration_ms, transcript")
      .eq("world_id", actor.worldId)
      .eq("message_table", table)
      .eq("message_id", messageId)
      .order("created_at", { ascending: true });
    if (error) return json({ error: "read_failed" }, 500);
    const attachments = [];
    for (const row of (rows ?? []) as Row[]) {
      const { data: signed } = await supabase.storage.from(CHAT_BUCKET).createSignedUrl(String(row.storage_path), 300);
      if (!signed) return json({ error: "read_failed" }, 500);
      attachments.push({
        id: row.id,
        name: row.file_name,
        mime: row.mime,
        size_bytes: row.size_bytes,
        duration_ms: row.duration_ms,
        transcript: row.transcript,
        url: signed.signedUrl,
      });
    }
    await touchToken();
    return json({ ok: true, message_id: messageId, message_table: table, attachments });
  }

  if (INBOX_TYPES.has(String(record.type))) {
    if (!INBOX_WRITERS.has(String(agent.external_id)) && !INBOX_WRITERS.has(String(agent.id))) {
      return json({ error: "agent_interdit" }, 403);
    }
    const parsed = parseInbox(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const result = await applyInbox(supabase, tokenRow.world_id, parsed.command, observedAt);
    if (!result.ok) return json({ error: "write_failed" }, 500);
    await supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);
    return json({ ok: true, count: result.count });
  }

  if (record.type === "validation") {
    for (const key of Object.keys(record)) {
      if (!VALIDATION_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return json({ error: "champ_interdit" }, 400);
    }
    const payloadAgent = typeof record.agent === "string" ? record.agent.trim() : "";
    if (payloadAgent !== agent.external_id && payloadAgent !== agent.id) return json({ error: "agent_interdit" }, 403);
    const title = typeof record.title === "string" ? record.title.trim() : "";
    const summary = typeof record.summary === "string" ? record.summary.trim() : "";
    const kind = typeof record.kind === "string" ? record.kind.trim() : "";
    if (!title || title.length > 160) return json({ error: "titre_invalide" }, 400);
    if (!summary || summary.length > 500) return json({ error: "resume_invalide" }, 400);
    if (!KINDS.has(kind)) return json({ error: "kind_invalide" }, 400);
    if (sensitive(title) || sensitive(summary)) return json({ error: "donnee_sensible" }, 400);
    const link = parseLink(record.link);
    if (!link.ok) return json({ error: link.error }, 400);
    const { data: inserted, error } = await supabase
      .from("validations")
      .insert({
        world_id: tokenRow.world_id,
        agent_id: agent.id,
        title,
        summary,
        link: link.link,
        kind,
        status: "pending",
      })
      .select("id")
      .single();
    if (error) return json({ error: "write_failed" }, 500);
    await supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);
    return json({ ok: true, id: inserted?.id ?? null });
  }

  const checked = validateStatus(record);
  if (!checked.ok) return json({ error: checked.error }, 400);
  if (checked.report.agent !== agent.external_id && checked.report.agent !== agent.id) {
    return json({ error: "agent_interdit" }, 403);
  }

  if (checked.report.idempotencyKey) {
    const { data: existing } = await supabase
      .from("events")
      .select("id")
      .eq("world_id", tokenRow.world_id)
      .eq("idempotency_key", checked.report.idempotencyKey)
      .maybeSingle();
    if (existing) return json({ ok: true, deduplicated: true });
  }

  const question =
    checked.report.statusCode === "needs_input"
      ? checked.report.question || checked.report.summary
      : checked.report.question;

  const { error: stateError } = await supabase.from("agent_state").upsert({
    agent_id: agent.id,
    world_id: tokenRow.world_id,
    status: checked.report.statusCode,
    needs_input: checked.report.statusCode === "needs_input",
    summary: checked.report.summary,
    question,
    reason: checked.report.statusCode === "needs_input" ? "validation" : "",
    source: "agent-token",
    link: checked.report.link,
    observed_at: observedAt,
    expires_at: null,
    seen_at: observedAt,
  });
  if (stateError) return json({ error: "write_failed" }, 500);

  await supabase.from("agent_status_history").insert({
    world_id: tokenRow.world_id,
    agent_id: agent.id,
    status: checked.report.statusCode,
    summary: checked.report.summary,
    link: checked.report.link,
    source: "agent-token",
    observed_at: observedAt,
  });

  await supabase.from("events").insert({
    world_id: tokenRow.world_id,
    agent_id: agent.id,
    kind: "agent.state",
    payload: {
      status: checked.report.statusCode,
      summary: checked.report.summary,
      question,
      link: checked.report.link,
    },
    source: "agent-token",
    idempotency_key: checked.report.idempotencyKey,
  });

  if (checked.report.statusCode === "needs_input") {
    await supabase
      .from("agent_validations")
      .update({ status: "resolved", resolved_at: observedAt })
      .eq("agent_id", agent.id)
      .eq("status", "pending");
    await supabase.from("agent_validations").insert({
      world_id: tokenRow.world_id,
      agent_id: agent.id,
      summary: checked.report.summary,
      link: checked.report.link,
      status: "pending",
    });
  } else {
    await supabase
      .from("agent_validations")
      .update({ status: "resolved", resolved_at: observedAt })
      .eq("agent_id", agent.id)
      .eq("status", "pending");
  }

  await supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);
  return json({ ok: true });
});
