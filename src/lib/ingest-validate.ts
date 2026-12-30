/** Validation stricte des rapports d'agents. Aucune donnée sensible. */

import { CHAT_MAX_ATTACHMENTS, CHAT_MAX_BODY, CHAT_MAX_FILE_BYTES, cleanFileName, cleanMime } from "./chat";

export const STATUS_FROM_LABEL: Record<string, string> = {
  Disponible: "waiting_work",
  "En cours": "working",
  "Attend ta validation": "needs_input",
  Bloqué: "error",
  Terminé: "done",
  "En pause": "on_break",
  Absent: "offline",
};

export const ALLOWED_STATUS_LABELS = Object.keys(STATUS_FROM_LABEL);

const ALLOWED_KEYS = new Set(["agent", "status", "summary", "link", "idempotency_key", "question", "type"]);
const VALIDATION_KEYS = new Set(["type", "agent", "title", "summary", "link", "kind", "idempotency_key"]);
const KINDS = new Set(["mail", "facture", "document", "autre"]);

const FORBIDDEN_KEY = /(student|eleve|élève|grade|note|iban|bank|banque|rib|bic|salary|salaire|password|secret|token|card|carte|ssn|email|telephone|phone)/i;

const SENSITIVE_TEXT = [
  /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\b(?:iban|rib|bic|mot de passe|password)\b/i,
  /\b(?:note|moyenne)\b.{0,40}\d{1,2}(?:[.,]\d+)?\s*\/\s*20\b/i,
  /\b(?:élève|eleve|étudiant|etudiant)\b.{0,40}\b(?:note|moyenne|\d{1,2}\s*\/\s*20)\b/i,
  /\b\d{1,2}(?:[.,]\d+)?\s*\/\s*20\b/,
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

export type IngestReport = {
  agent: string;
  status: string;
  statusCode: string;
  summary: string;
  link: string | null;
  question: string | null;
  idempotencyKey: string | null;
};

export type IngestValidationDoc = {
  agent: string;
  title: string;
  summary: string;
  kind: "mail" | "facture" | "document" | "autre";
  link: string | null;
  idempotencyKey: string | null;
};

export type IngestGrokReply = ChatContent & { inReplyTo: string };

export type IngestValidation =
  | { ok: true; report: IngestReport }
  | { ok: false; error: string };

function sensitive(value: string): boolean {
  return SENSITIVE_TEXT.some((pattern) => pattern.test(value));
}

function parseLink(value: unknown): { ok: true; link: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, link: null };
  if (typeof value !== "string") return { ok: false, error: "lien_invalide" };
  const raw = value.trim();
  if (raw.length > 500) return { ok: false, error: "lien_invalide" };
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { ok: false, error: "lien_invalide" };
    if (sensitive(raw)) return { ok: false, error: "donnee_sensible" };
    return { ok: true, link: parsed.toString() };
  } catch {
    return { ok: false, error: "lien_invalide" };
  }
}

function parseIdempotency(value: unknown): { ok: true; key: string | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, key: null };
  if (typeof value !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(value)) {
    return { ok: false, error: "idempotence_invalide" };
  }
  return { ok: true, key: value };
}

export function validateValidationPayload(body: unknown): { ok: true; report: IngestValidationDoc } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!VALIDATION_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  const agent = typeof record.agent === "string" ? record.agent.trim() : "";
  if (!UUID.test(agent)) return { ok: false, error: "agent_invalide" };
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (!title || title.length > 160) return { ok: false, error: "titre_invalide" };
  const summary = typeof record.summary === "string" ? record.summary.trim() : "";
  if (!summary || summary.length > 500) return { ok: false, error: "resume_invalide" };
  const kind = typeof record.kind === "string" ? record.kind.trim() : "";
  if (!KINDS.has(kind)) return { ok: false, error: "kind_invalide" };
  if (sensitive(title) || sensitive(summary)) return { ok: false, error: "donnee_sensible" };
  const link = parseLink(record.link);
  if (!link.ok) return link;
  const idem = parseIdempotency(record.idempotency_key);
  if (!idem.ok) return idem;
  return {
    ok: true,
    report: {
      agent,
      title,
      summary,
      kind: kind as IngestValidationDoc["kind"],
      link: link.link,
      idempotencyKey: idem.key,
    },
  };
}

export function validateIngestPayload(body: unknown): IngestValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "payload_invalide" };
  }
  const record = body as Record<string, unknown>;
  if (record.type === "validation" || Object.hasOwn(CHAT_KEYS, String(record.type)) || INBOX_TYPES.has(String(record.type))) {
    return { ok: false, error: "type_dedie" };
  }
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key) || FORBIDDEN_KEY.test(key)) {
      return { ok: false, error: "champ_interdit" };
    }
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

  return {
    ok: true,
    report: { agent, status, statusCode, summary, link: link.link, question, idempotencyKey: idem.key },
  };
}

export type InboxEntry = {
  source: string;
  external_key: string;
  person_name: string;
  avatar_url: string | null;
  subject: string;
  permalink: string | null;
  received_at: string;
};

export type InboxCommand =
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

export function validateInboxPayload(body: unknown): { ok: true; command: InboxCommand } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  return parseInbox(body as Record<string, unknown>);
}

export function canWriteInbox(agentKey: string): boolean {
  return INBOX_WRITERS.has(agentKey);
}

export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname !== "nzgjegjysjaxjxlomjxf.supabase.co") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/* --- Chat : réponses avec pièces jointes --- */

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
export const INGEST_MAX_REQUEST_BYTES = 6 * 1024 * 1024;
export const CHAT_MAX_INLINE_BYTES = 4 * 1024 * 1024;

export type ChatInlineFile = { name: string; mime: string; data: string; size: number };

export type ChatContent = {
  body: string;
  files: ChatInlineFile[];
  attachmentIds: string[];
  durationMs: number | null;
  transcript: string | null;
};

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

export function validateChatReplyPayload(body: unknown): Checked<ChatContent> {
  const record = chatRecord(body, "chat_reply");
  return record.ok ? parseChatContent(record.report) : record;
}

export function validateGrokReplyPayload(body: unknown): Checked<IngestGrokReply> {
  const record = chatRecord(body, "grok_reply");
  if (!record.ok) return record;
  const inReplyTo = typeof record.report.in_reply_to === "string" ? record.report.in_reply_to.trim() : "";
  if (!UUID.test(inReplyTo)) return { ok: false, error: "reponse_invalide" };
  const content = parseChatContent(record.report);
  return content.ok ? { ok: true, report: { inReplyTo, ...content.report } } : content;
}

export function validateChatUploadPayload(body: unknown): Checked<{ name: string; mime: string; size: number }> {
  const record = chatRecord(body, "chat_upload_url");
  if (!record.ok) return record;
  const { name, mime, size } = record.report;
  if (typeof name !== "string" || !name.trim() || name.length > 500) return { ok: false, error: "nom_invalide" };
  if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) return { ok: false, error: "taille_invalide" };
  if (size > CHAT_MAX_FILE_BYTES) return { ok: false, error: "fichier_trop_gros" };
  return { ok: true, report: { name: cleanFileName(name), mime: cleanMime(mime), size } };
}

export function validateChatAttachmentsGetPayload(body: unknown): Checked<{ messageId: string }> {
  const record = chatRecord(body, "chat_attachments_get");
  if (!record.ok) return record;
  const messageId = typeof record.report.message_id === "string" ? record.report.message_id.trim() : "";
  if (!UUID.test(messageId)) return { ok: false, error: "message_invalide" };
  return { ok: true, report: { messageId } };
}

/** Seuls Grok Bot (le relais) et Hector peuvent lire les fichiers d'un message. */
export function canReadChatAttachments(agentKey: string): boolean {
  return CHAT_READERS.has(agentKey);
}
