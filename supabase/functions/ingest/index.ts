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
const INBOX_TYPES = new Set(["inbox_upsert", "inbox_resolve", "inbox_sync", "inbox_reply_draft", "inbox_reply_status", "inbox_history"]);
const INBOX_KEYS: Record<string, Set<string>> = {
  inbox_upsert: new Set(["type", "items"]),
  inbox_resolve: new Set(["type", "external_keys"]),
  inbox_sync: new Set(["type", "source", "pending_keys"]),
  inbox_reply_draft: new Set(["type", "external_key", "inbox_item_id", "reply_draft", "context_summary"]),
  inbox_history: new Set(["type", "external_key", "inbox_item_id", "history"]),
  inbox_reply_status: new Set(["type", "external_key", "inbox_item_id", "status", "error", "revision"]),
};
const INBOX_ITEM_KEYS = new Set([
  "source",
  "external_key",
  "person_name",
  "avatar_url",
  "subject",
  "permalink",
  "received_at",
  "context_summary",
  "reply_draft",
  "needs_reply",
  "triage_reason",
  "history",
]);
const INBOX_SOURCES = new Set(["slack", "discord", "mail", "whatsapp", "sms", "autre"]);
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
  context_summary?: string;
  reply_draft?: string;
  needs_reply?: boolean;
  triage_reason?: string;
  history?: HistoryMessage[];
};

type InboxTarget = { externalKey: string } | { itemId: string };

type InboxCommand =
  | { type: "inbox_history"; target: InboxTarget; history: HistoryMessage[] }
  | { type: "inbox_upsert"; items: InboxEntry[] }
  | { type: "inbox_resolve"; externalKeys: string[] }
  | { type: "inbox_sync"; source: string; pendingKeys: string[] }
  | { type: "inbox_reply_draft"; target: InboxTarget; replyDraft: string; contextSummary: string | null }
  | {
      type: "inbox_reply_status";
      target: InboxTarget;
      status: "sent" | "failed";
      failure: string | null;
      revision: number | null;
    };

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

/** Texte libre facultatif : undefined = absent. */
function parseText(
  value: unknown,
  max: number,
  error: string,
): { ok: true; text: string | undefined } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, text: undefined };
  if (typeof value !== "string") return { ok: false, error };
  const text = value.replace(/\r\n?/g, "\n").trim();
  if ([...text].length > max) return { ok: false, error };
  if (sensitive(text)) return { ok: false, error: "donnee_sensible" };
  return { ok: true, text: text || undefined };
}

/* --- Historique de conversation (bloc identique dans src/lib/ingest-validate.ts et la fonction ingest) --- */

const HISTORY_KEYS = new Set(["author", "from_leo", "text", "sent_at"]);
const HISTORY_MAX = 8;
const HISTORY_MAX_INPUT = 100;
const HISTORY_MAX_AUTHOR = 80;
const HISTORY_MAX_TEXT = 1000;
const HISTORY_MAX_RAW = 20_000;
const HISTORY_MASKED = "[message masqué : donnée sensible]";

type HistoryMessage = { author: string; from_leo: boolean; text: string; sent_at: string };

/** En plus de sensitive() : un message concerné est remplacé en entier. */
const HISTORY_SECRETS = [
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAKIA[A-Z0-9]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|-----BEGIN [A-Z ]*KEY/,
  /\b(?:mdp|passwd|api[ _-]?key|cle api|secret|token)\b\s*(?:[:=]|est\b|is\b)/i,
  /\b(?:cvv|cvc|cryptogramme|carte (?:bancaire|bleue)|(?:numero|n°) de compte|compte bancaire|solde (?:de|du) (?:votre |ton |mon )?compte)\b/i,
  /\b(?:note|moyenne)s?\b.{0,40}\b\d{1,2}(?:[.,]\d+)?\s*sur\s*20\b/i,
  /\b(?:eleve|etudiante?)s?\b.{0,60}\b(?:note|moyenne)\b.{0,20}\d/i,
];

const PHONE_NUMBERS = [
  /(?<![\w+])(?:\+|00)\d{1,3}(?:[\s.()-]{0,3}\d){6,12}(?!\d)/g,
  /(?<![\w+])0[1-9](?:[\s.-]?\d{2}){4}(?!\d)/g,
  /(?<![\w+])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)/g,
  /(?<![\w+])\d{9,}(?!\d)/g,
];

/** Coupe les réponses citées et les signatures : seul le message lui-même reste. */
function stripQuotesAndSignature(value: string): string {
  let text = value;
  const markers = [
    /^[ \t]*(?:Le|On)\s(?=[^\n]*(?:\n[^\n]*){0,2}?\d)[^\n]*(?:\n[^\n]*){0,2}?(?:a[ \t\n]+écrit|wrote)[ \t\u00a0\u202f]*:[ \t]*$/m,
    /^[ \t]*-{2,}[ \t]*(?:Message d'origine|Message original|Original Message|Forwarded message|Message transféré)/im,
    /^[ \t]*_{10,}[ \t]*$/m,
    /^[ \t]*\*?(?:De|From)[ \t\u00a0]?:[^\n]*\n(?:[^\n]*\n)?[ \t]*\*?(?:Envoyé|Date|Sent)[ \t\u00a0]?:/m,
    /^--[ \t]*$/m,
    /^[ \t]*(?:Envoyé (?:de|depuis) (?:mon|ma)|Sent from my|Get Outlook for|Télécharger Outlook)\b/im,
  ];
  for (const marker of markers) {
    const found = marker.exec(text);
    if (found) text = text.slice(0, found.index);
  }
  const lines = text.split("\n").filter((line) => !/^[ \t]*>/.test(line));
  const closing =
    /^[ \t]*(?:(?:bien )?cordialement|bien [àa] (?:toi|vous)|(?:best|kind|warm) regards|regards|sinc[èe]res salutations)[ \t]*[,.!]?[ \t]*$/i;
  const at = lines.findIndex((line, index) => index > 0 && lines.length - index <= 10 && closing.test(line));
  return (at < 0 ? lines : lines.slice(0, at)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const plainText = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

function isSensitiveMessage(value: string): boolean {
  const plain = plainText(value);
  return sensitive(value) || sensitive(plain) || HISTORY_SECRETS.some((pattern) => pattern.test(plain));
}

function maskNumbers(value: string): string {
  let text = value;
  for (const pattern of PHONE_NUMBERS) text = text.replace(pattern, "[numéro masqué]");
  // Un message réduit à quelques chiffres est presque toujours un code.
  if (/^\W*\d(?:[ -]?\d){3,7}\W*$/.test(text)) return "[code masqué]";
  if (/\b(?:codes?|otp|pin|2fa|mfa|digicode|passcode|verification)\b/i.test(plainText(text))) {
    text = text.replace(/\b(?:\d{3}[ -]\d{3}|(?=[A-Za-z-]*\d[A-Za-z-]*\d)[A-Za-z0-9-]{4,12})\b/g, "[code masqué]");
  }
  return text;
}

function clip(value: string, max: number): string {
  const chars = [...value];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : value;
}

/** Caractères de contrôle et demi-paires refusés par jsonb. */
const printable = (value: string) =>
  value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]|\p{Surrogate}/gu, "");

/** Les liens peuvent porter un jeton : aucun n'est conservé. */
const withoutLinks = (value: string) => value.replace(/\b(?:https?:\/\/|www\.)[^\s<>"]+/gi, "[lien]");

function cleanAuthor(value: string): string {
  const name = withoutLinks(printable(value))
    .replace(/<[^<>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || isSensitiveMessage(name)) return "Contact";
  return clip(maskNumbers(name), HISTORY_MAX_AUTHOR);
}

/** null : message vide une fois nettoyé. Le contenu sensible n'est jamais conservé, même en partie. */
function cleanMessage(value: string): string | null {
  const text = withoutLinks(stripQuotesAndSignature(printable(value.slice(0, HISTORY_MAX_RAW))));
  if (!text) return null;
  return isSensitiveMessage(text) ? HISTORY_MASKED : clip(maskNumbers(text), HISTORY_MAX_TEXT);
}

/** Les HISTORY_MAX messages les plus récents, du plus ancien au plus récent. */
function parseHistory(value: unknown): { ok: true; history: HistoryMessage[] } | { ok: false; error: string } {
  const invalid = { ok: false as const, error: "historique_invalide" };
  if (!Array.isArray(value) || value.length > HISTORY_MAX_INPUT) return invalid;
  const messages: HistoryMessage[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid;
    const message = raw as Record<string, unknown>;
    if (Object.keys(message).some((key) => !HISTORY_KEYS.has(key))) return { ok: false, error: "champ_interdit" };
    const { author, from_leo, text, sent_at } = message;
    if (typeof author !== "string" || typeof from_leo !== "boolean" || typeof text !== "string") return invalid;
    if (typeof sent_at !== "string" || !ISO_DATE.test(sent_at) || !Number.isFinite(Date.parse(sent_at))) return invalid;
    const cleaned = cleanMessage(text);
    if (cleaned === null) continue;
    messages.push({ author: cleanAuthor(author), from_leo, text: cleaned, sent_at: new Date(sent_at).toISOString() });
  }
  messages.sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at));
  return { ok: true, history: messages.slice(-HISTORY_MAX) };
}

/* --- Fin du bloc historique --- */

/** inbox_reply_draft et inbox_reply_status désignent l'élément par external_key ou inbox_item_id. */
function parseTarget(record: Record<string, unknown>): InboxTarget | null {
  const key = record.external_key;
  const id = record.inbox_item_id;
  if (key != null && id == null) return typeof key === "string" && EXTERNAL_KEY.test(key) ? { externalKey: key } : null;
  if (id != null && key == null) return typeof id === "string" && UUID.test(id) ? { itemId: id } : null;
  return null;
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
  const context = parseText(item.context_summary, 600, "contexte_invalide");
  if (!context.ok) return context;
  const draft = parseText(item.reply_draft, 4000, "proposition_invalide");
  if (!draft.ok) return draft;
  const reason = parseText(
    typeof item.triage_reason === "string" ? item.triage_reason.replace(/\s+/g, " ") : item.triage_reason,
    160,
    "raison_invalide",
  );
  if (!reason.ok) return reason;
  if (item.needs_reply != null && typeof item.needs_reply !== "boolean") return { ok: false, error: "triage_invalide" };
  // [] efface l'historique ; absent, ou entièrement vide après nettoyage, le conserve.
  let history: HistoryMessage[] | undefined;
  if (item.history != null) {
    const parsed = parseHistory(item.history);
    if (!parsed.ok) return parsed;
    if (parsed.history.length > 0 || (item.history as unknown[]).length === 0) history = parsed.history;
  }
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
      ...(context.text === undefined ? {} : { context_summary: context.text }),
      ...(draft.text === undefined ? {} : { reply_draft: draft.text }),
      ...(typeof item.needs_reply === "boolean" ? { needs_reply: item.needs_reply } : {}),
      ...(reason.text === undefined ? {} : { triage_reason: reason.text }),
      ...(history === undefined ? {} : { history }),
    },
  };
}

/* --- Triage et propositions (bloc identique dans src/lib/ingest-validate.ts et la fonction ingest) --- */

const ACK_REASON = "Simple accusé de réception";
const ACK_PHRASES = new Set(
  [
    "top", "top merci", "parfait", "parfait merci", "super", "super merci", "nickel", "nickel merci",
    "merci", "merci beaucoup", "merci a toi", "merci pour tout", "ok merci", "ok parfait", "ok super",
    "d accord merci", "c est note", "bien note", "bien recu", "bien recu merci", "ca marche",
    "ca marche merci", "genial merci",
  ],
);

/** Volontairement étroit : le texte entier doit être un accusé de réception connu, sans question. */
function isPureAcknowledgement(text: string): boolean {
  if (text.includes("?")) return false;
  const plain = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ACK_PHRASES.has(plain);
}

type StoredItem = Record<string, unknown> | undefined;

/** Un nouveau message rouvre une discussion répondue. */
function reopens(old: StoredItem, receivedAt: string): boolean {
  return old?.status === "answered" && Date.parse(receivedAt) > Date.parse(String(old.received_at));
}

/** Colonnes de triage à écrire, ou null. Le choix de Léo (triage_override) n'est jamais touché. */
function triagePatch(old: StoredItem, item: InboxEntry): Record<string, unknown> | null {
  if (old?.triage_override) return null;
  if (item.needs_reply !== undefined) {
    return { needs_reply: item.needs_reply, triage_reason: item.needs_reply ? null : (item.triage_reason ?? null) };
  }
  // Sans avis de l'agent : seul un premier message, ou un nouveau sur une discussion close ou
  // déjà filtrée, est examiné. Un « merci » ne masque pas une question encore ouverte.
  const newer = old && Date.parse(item.received_at) > Date.parse(String(old.received_at));
  if (old && !(newer && (old.status === "answered" || old.needs_reply === false))) {
    return item.triage_reason !== undefined ? { triage_reason: item.triage_reason } : null;
  }
  const ack = isPureAcknowledgement(item.subject);
  if (!old && !ack && item.triage_reason === undefined) return null;
  return { needs_reply: !ack, triage_reason: ack ? ACK_REASON : (item.triage_reason ?? null) };
}

/** Colonnes d'une proposition reçue avec inbox_upsert, ou null si elle n'apporte rien. */
function upsertDraftPatch(old: StoredItem, item: InboxEntry): Record<string, unknown> | null {
  if (!item.reply_draft || item.reply_draft === old?.reply_agent_draft) return null;
  // Un texte validé ou envoyé ne bouge pas sur une simple resynchronisation.
  const locked = old?.reply_status === "validated" || old?.reply_status === "sent";
  if (locked && !reopens(old, item.received_at)) return null;
  return draftColumns(old, item.reply_draft);
}

function draftColumns(old: StoredItem, draft: string): Record<string, unknown> {
  return {
    reply_draft: draft,
    reply_agent_draft: draft,
    reply_revision: Number(old?.reply_revision ?? 0) + 1,
    reply_status: "ready",
    reply_error: null,
    reply_requested_at: null,
  };
}

/** Nouveau message après une réponse : l'ancienne proposition ne vaut plus. */
function reopenColumns(old: StoredItem): Record<string, unknown> {
  return {
    status: "pending",
    snooze_until: null,
    context_summary: null,
    reply_draft: null,
    reply_revision: Number(old?.reply_revision ?? 0) + 1,
    reply_status: "none",
    reply_error: null,
    reply_requested_at: null,
    reply_validated_at: null,
    reply_sent_at: null,
  };
}

/* --- Fin du bloc triage et propositions --- */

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
  if (type === "inbox_history") {
    const target = parseTarget(record);
    if (!target) return { ok: false, error: "cle_invalide" };
    const parsed = parseHistory(record.history);
    if (!parsed.ok) return parsed;
    // Rien d'exploitable après nettoyage : on n'efface pas l'existant par accident.
    if (parsed.history.length === 0 && (record.history as unknown[]).length > 0) {
      return { ok: false, error: "historique_vide" };
    }
    return { ok: true, command: { type, target, history: parsed.history } };
  }
  if (type === "inbox_reply_draft") {
    const target = parseTarget(record);
    if (!target) return { ok: false, error: "cle_invalide" };
    const draft = parseText(record.reply_draft, 4000, "proposition_invalide");
    if (!draft.ok) return draft;
    if (!draft.text) return { ok: false, error: "proposition_invalide" };
    const context = parseText(record.context_summary, 600, "contexte_invalide");
    if (!context.ok) return context;
    return { ok: true, command: { type, target, replyDraft: draft.text, contextSummary: context.text ?? null } };
  }
  if (type === "inbox_reply_status") {
    const target = parseTarget(record);
    if (!target) return { ok: false, error: "cle_invalide" };
    const status = record.status;
    if (status !== "sent" && status !== "failed") return { ok: false, error: "statut_invalide" };
    const failure = parseText(record.error, 300, "erreur_invalide");
    if (!failure.ok) return failure;
    const revision = record.revision ?? null;
    if (revision !== null && (typeof revision !== "number" || !Number.isInteger(revision) || revision < 0)) {
      return { ok: false, error: "revision_invalide" };
    }
    return { ok: true, command: { type, target, status, failure: failure.text ?? null, revision } };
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

const historyColumn = (history: HistoryMessage[]) => (history.length > 0 ? history : null);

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
): Promise<{ ok: boolean; count: number; missing?: boolean; ignored?: string }> {
  if (command.type === "inbox_reply_draft" || command.type === "inbox_reply_status") {
    return applyInboxReply(supabase, worldId, command, now);
  }
  if (command.type === "inbox_history") {
    // Seul l'historique est écrit : proposition, révision et état restent intacts.
    const [column, value] =
      "itemId" in command.target ? ["id", command.target.itemId] : ["external_key", command.target.externalKey];
    const { data, error } = await supabase
      .from("inbox_items")
      .update({ history: historyColumn(command.history), updated_at: now })
      .eq("world_id", worldId)
      .eq(column, value)
      .select("id");
    if (error) return { ok: false, count: 0 };
    return data?.length ? { ok: true, count: 1 } : { ok: true, count: 0, missing: true };
  }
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
      .select("id, external_key, triage_override")
      .eq("world_id", worldId)
      .eq("source", command.source)
      .in("status", ["pending", "snoozed"])
      .limit(1000);
    if (error) return failed;
    const waiting = new Set(command.pendingKeys);
    // Un élément restauré par Léo reste affiché : seul inbox_resolve (ou Léo) le ferme.
    const ids = ((open ?? []) as Row[])
      .filter((row) => row.triage_override !== "restored" && !waiting.has(String(row.external_key)))
      .map((row) => row.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error: writeError } = await supabase.from("inbox_items").update(answered).in("id", ids.slice(i, i + 100));
      if (writeError) return failed;
    }
    return { ok: true, count: ids.length };
  }

  const keys = command.items.map((item) => item.external_key);
  const { data: existing, error: readError } = await supabase
    .from("inbox_items")
    .select("*")
    .eq("world_id", worldId)
    .in("external_key", keys);
  if (readError) return failed;
  const known = new Map(((existing ?? []) as Row[]).map((row) => [String(row.external_key), row]));
  const reopen: string[] = [];
  const rows = command.items.map((entry) => {
    // Triage et proposition sont écrits à part, avec leurs gardes (voir plus bas).
    const item: InboxEntry = { ...entry };
    delete item.context_summary;
    delete item.reply_draft;
    delete item.needs_reply;
    delete item.triage_reason;
    delete item.history;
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

  // L'upsert n'écrit jamais ces colonnes : un clic de Léo entre la lecture et l'écriture est conservé.
  const reopened = new Set(reopen);
  for (const item of command.items) {
    const old = known.get(item.external_key);
    const update = (values: Row) =>
      supabase
        .from("inbox_items")
        .update({ ...values, updated_at: now })
        .eq("world_id", worldId)
        .eq("external_key", item.external_key);
    if (reopened.has(item.external_key)) {
      const { error: reopenError } = await update(reopenColumns(old)).eq("status", "answered");
      if (reopenError) return failed;
    }
    const triage = triagePatch(old, item);
    if (triage) {
      const { error: triageError } = await update(triage).is("triage_override", null);
      if (triageError) return failed;
    }
    if (item.context_summary !== undefined) {
      const { error: contextError } = await update({ context_summary: item.context_summary });
      if (contextError) return failed;
    }
    if (item.history !== undefined) {
      const { error: historyError } = await update({ history: historyColumn(item.history) });
      if (historyError) return failed;
    }
    const draft = upsertDraftPatch(old, item);
    if (draft) {
      let query;
      if (reopened.has(item.external_key)) {
        query = update({ ...draft, reply_revision: Number(old?.reply_revision ?? 0) + 2 });
      } else {
        query = update(draft)
          .eq("reply_revision", Number(old?.reply_revision ?? 0))
          .neq("reply_status", "validated")
          .neq("reply_status", "sent");
      }
      const { error: draftError } = await query;
      if (draftError) return failed;
    }
  }
  return { ok: true, count: rows.length };
}

async function applyInboxReply(
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  worldId: string,
  command: Extract<InboxCommand, { type: "inbox_reply_draft" | "inbox_reply_status" }>,
  now: string,
): Promise<{ ok: boolean; count: number; missing?: boolean; ignored?: string }> {
  const failed = { ok: false, count: 0 };
  const [column, value] =
    "itemId" in command.target ? ["id", command.target.itemId] : ["external_key", command.target.externalKey];
  // Deux essais : la révision lue peut avoir avancé entre la lecture et l'écriture.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: old, error: readError } = await supabase
      .from("inbox_items")
      .select("*")
      .eq("world_id", worldId)
      .eq(column, value)
      .maybeSingle();
    if (readError) return failed;
    if (!old) return { ok: true, count: 0, missing: true };
    if (old.reply_status === "sent") return { ok: true, count: 0, ignored: "deja_envoyee" };
    let changes: Row;
    if (command.type === "inbox_reply_draft") {
      if (old.reply_status === "validated") return { ok: true, count: 0, ignored: "deja_validee" };
      changes = draftColumns(old, command.replyDraft);
      if (command.contextSummary !== null) changes.context_summary = command.contextSummary;
    } else if (command.status === "sent") {
      // Même pour une révision dépassée : un message est parti, il ne doit pas repartir.
      changes = { reply_status: "sent", reply_sent_at: now, reply_error: null, status: "answered", snooze_until: null };
    } else {
      if (command.revision !== null && command.revision !== Number(old.reply_revision ?? 0)) {
        return { ok: true, count: 0, ignored: "revision_perimee" };
      }
      changes = { reply_status: "failed", reply_error: command.failure ?? "Échec signalé par l'agent." };
    }
    let updateQuery = supabase
      .from("inbox_items")
      .update({ ...changes, updated_at: now })
      .eq("world_id", worldId)
      .eq("id", old.id)
      .eq("reply_revision", Number(old.reply_revision ?? 0))
      .neq("reply_status", "sent");
    if (command.type === "inbox_reply_draft") {
      updateQuery = updateQuery.neq("reply_status", "validated");
    }
    const { data, error } = await updateQuery.select("id");
    if (error) return failed;
    if (data?.length) return { ok: true, count: 1 };
  }
  return failed;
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

/* --- Import de conversations (chat_import) --- */

const IMPORT_KEYS = new Set(["type", "agent_id", "messages"]);
const IMPORT_MESSAGE_KEYS = new Set(["external_key", "side", "body", "created_at", "attachments"]);
const IMPORT_EXTERNAL_KEY = /^[A-Za-z0-9:_.\-]{1,200}$/;
const IMPORT_MAX_MESSAGES = 50;
const IMPORT_DUPLICATE_WINDOW_MS = 15 * 60_000;
const IMPORT_MASK = "[masqué]";
const IMPORT_GRADES_MASK = "[message masqué : notes d'étudiants]";

/** Jetons reconnaissables à leur forme. */
const SECRET_SHAPES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsb_secret_[A-Za-z0-9_-]{4,}/g,
  /\b(?:sk|rk)[-_][A-Za-z0-9_-]{16,}/g,
  /\bxox[a-z]-[A-Za-z0-9-]{8,}/g,
  /\bxapp-[A-Za-z0-9-]{8,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bqg_[A-Za-z0-9_-]{32,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+){0,2}/g,
  /\b[MNO][A-Za-z0-9_-]{23,}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}/g,
  /https:\/\/(?:hooks\.slack\.com\/services|(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks)\/[^\s)>\]]+/g,
];

const PASSWORD_WORD = "(?:mots?\\s+de\\s+passe|passwords?|passwd|mdp)";
// « mot de passe [du wifi] : valeur » ou « ... est valeur ».
const PASSWORD_ASSIGNED = new RegExp(
  `(${PASSWORD_WORD}(?:[ \\t]+[^\\s:=]+){0,4}?[*_\`"']*[ \\t]*(?:[:=]|\\best\\b|\\bis\\b)[ \\t\\r\\n*_\`"'«]*)([^\\s\`"'»]+)`,
  "gi",
);
// « mdp Soleil42! » : sans séparateur, seulement si la suite ressemble à un secret.
const PASSWORD_BARE = new RegExp(
  `(${PASSWORD_WORD}[ \\t*_\`"'«]+)((?=[^\\s\`"'»]*[0-9!@#$%^&*+=])[^\\s\`"'»]{4,})`,
  "gi",
);
const HARMLESS_VALUES =
  /^(?:à|a|le|la|les|l|un|une|de|du|des|pas|plus|bien|très|trop|bon|correct|incorrect|faux|valide|invalide|expiré|expire|changé|modifié|réinitialisé|oublié|perdu|requis|obligatoire|demandé|refusé|accepté|enregistré|toujours|encore|maintenant|celui|dans|sur|envoyé|the|not|now|expired|required|wrong|\[masqué\])[.,;:!?)]*$/i;

const API_KEY_ASSIGNED =
  /((?:api[ _-]?key|cl[ée]s?[ _-]api|client[_ -]?secret|access[_ -]?token|refresh[_ -]?token|secret|token|jeton)[*_`"']*[ \t]*(?:[:=]|\best\b)[ \t*_`"'«]*)((?=[A-Za-z0-9._~+\/=-]*\d)[A-Za-z0-9._~+\/=-]{8,}|[A-Za-z0-9._~+\/=-]{20,})/gi;
const ENV_ASSIGNED = /\b([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD)[A-Z0-9_]*[ \t]*=[ \t]*["']?)([^\s"'`]{4,})/g;
const BEARER = /\b(Bearer[ \t]+)((?=[A-Za-z0-9._~+\/=-]*[0-9._~+\/=])[A-Za-z0-9._~+\/=-]{8,}|[A-Za-z0-9._~+\/=-]{16,})/gi;
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s\/:@]+:)([^\s\/@]+)(?=@)/gi;

const IBAN = /\b[A-Z]{2}\d{2}(?:[ \u00a0]?[A-Z0-9]{4}){2,7}(?:[ \u00a0]?[A-Z0-9]{1,3})?\b/g;
const IBAN_COUNTRIES = /^(?:FR|BE|CH|DE|ES|IT|LU|NL|PT|GB|IE|AT|MC)/;
const CARD = /(?<![\/\d])\d(?:[ -]?\d){12,18}(?!\d)/g;

function validIban(value: string): boolean {
  const compact = value.replace(/\s/g, "");
  if (compact.length < 15 || compact.length > 34) return false;
  if (IBAN_COUNTRIES.test(compact)) return true;
  let rest = 0;
  for (const char of compact.slice(4) + compact.slice(0, 4)) {
    for (const digit of String(parseInt(char, 36))) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

function luhn(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 13 || digits.length > 19 || /^0+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

const GRADE = "(?:\\b\\d{1,2}(?:[.,]\\d+)?[ \\t]*(?:\\/[ \\t]*20\\b|sur[ \\t]+20\\b)|\\b[Nn]ote[ \\t]*(?:de|:|=)?[ \\t]*\\d{1,2}\\b)";
const NOT_A_NAME =
  "(?!(?:Note|Notes|Moyenne|Médiane|Total|Score|Barème|Classe|Groupe|Exercice|Question|Partie|Sujet|Devoir|Contrôle|Examen|Résultat|Résultats|Maximum|Minimum|Max|Min|Oui|Non|Le|La|Les|Un|Une|Des|Du|De|Ce|Cette|Ces|Il|Elle|On|Ça|Tu|Je|Nous|Vous|Voici|Voilà|Bonjour|Salut|Merci|Pour|Avec|Sur|Et|Ou|Mais|Donc|Si|En|Au|Aux|Ton|Ta|Tes|Mon|Ma|Mes|Son|Sa|Ses|Grok|Bot|QG)(?![\\p{L}]))";
const NAME = `(?<![\\p{L}])${NOT_A_NAME}(?:\\p{Lu}[\\p{Ll}]+(?:-\\p{Lu}[\\p{Ll}]+)?|\\p{Lu}{2,}(?:-\\p{Lu}{2,})?)(?![\\p{L}])`;
const HAS_GRADE = new RegExp(GRADE, "u");
const NAMED_GRADE = [
  // « Dupont : 14/20 », « Léa (12/20) », « Karim a eu 8 sur 20 »
  new RegExp(
    `${NAME}[ \\t*_]*(?:[:=(|;,>–-]|a eu|a obtenu|a|obtient|mérite|avec|est à)?[ \\t*_]*(?:une? )?(?:note )?(?:de )?${GRADE}`,
    "u",
  ),
  // « 14/20 pour Léa », « 9/20 à Karim »
  new RegExp(`${GRADE}[ \\t*_]*(?:pour|à|de|:|\\(|–|-)[ \\t*_]*${NAME}`, "u"),
  // « Marie Curie ... 12/20 » sur la même ligne.
  new RegExp(`${NAME}[ \\t]+${NAME}.*${GRADE}`, "u"),
  new RegExp(`(?:[ÉEée]l[èe]ve|[ÉEée]tudiante?|copie (?:de|d'))[ \\t]+${NAME}.*${GRADE}`, "u"),
  // « celui de Brahim, pour lequel je propose 4/20 »
  new RegExp(`${NAME}[^\\n]{0,60}?${GRADE}`, "u"),
];

/** Des notes attribuées à des personnes nommées (les moyennes de classe passent). */
function hasStudentGrades(text: string): boolean {
  const lines = text.split("\n");
  if (lines.some((line) => HAS_GRADE.test(line) && NAMED_GRADE.some((pattern) => pattern.test(line)))) return true;
  // Tableau : en-tête « Note » puis lignes « | Nom | 14 | ».
  const header = lines.some((line) => /\|.*\b(?:notes?|moyennes?)\b.*\||\|.*\/[ \t]*20.*\|/i.test(line));
  const row = new RegExp(`\\|[ \\t*_]*${NAME}[^|]*\\|(?:[^|]*\\|)*?[ \\t*_]*\\d{1,2}(?:[.,]\\d+)?[ \\t*_]*(?:\\/[ \\t]*20)?[ \\t*_]*\\|`, "u");
  return header && lines.some((line) => row.test(line));
}

/** Texte importé : secrets et coordonnées bancaires remplacés, notes nominatives retirées. */
function maskImportedText(text: string): string {
  if (hasStudentGrades(text)) return IMPORT_GRADES_MASK;
  let out = text;
  for (const pattern of SECRET_SHAPES) out = out.replace(pattern, IMPORT_MASK);
  out = out.replace(URL_CREDENTIALS, `$1${IMPORT_MASK}`);
  out = out.replace(BEARER, `$1${IMPORT_MASK}`);
  out = out.replace(ENV_ASSIGNED, `$1${IMPORT_MASK}`);
  out = out.replace(API_KEY_ASSIGNED, `$1${IMPORT_MASK}`);
  for (const pattern of [PASSWORD_ASSIGNED, PASSWORD_BARE]) {
    out = out.replace(pattern, (match, lead: string, value: string) =>
      HARMLESS_VALUES.test(value) || value.startsWith("[masqué") ? match : `${lead}${IMPORT_MASK}`,
    );
  }
  out = out.replace(IBAN, (match) => (validIban(match) ? IMPORT_MASK : match));
  return out.replace(CARD, (match) => (luhn(match) ? IMPORT_MASK : match));
}

/** Forme comparée pour reconnaître un message déjà passé par le QG. */
function normalizeImportBody(text: string): string {
  return maskImportedText(text).replace(/\s+/g, " ").trim();
}

type ImportMessage = {
  externalKey: string;
  side: "leo" | "agent";
  body: string;
  createdAt: string;
  files: ChatInlineFile[];
};

type ChatImport = { agentId: string; messages: ImportMessage[] };

function validateChatImportPayload(body: unknown): Checked<ChatImport> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  const record = body as Record<string, unknown>;
  if (!Object.keys(record).every((key) => IMPORT_KEYS.has(key))) return { ok: false, error: "champ_interdit" };
  if (record.type !== "chat_import") return { ok: false, error: "type_invalide" };
  const agentId = typeof record.agent_id === "string" ? record.agent_id : "";
  if (!UUID.test(agentId)) return { ok: false, error: "agent_invalide" };
  const raw = record.messages;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > IMPORT_MAX_MESSAGES) {
    return { ok: false, error: "liste_invalide" };
  }
  const messages: ImportMessage[] = [];
  const keys = new Set<string>();
  let inlineBytes = 0;
  for (const value of raw) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "element_invalide" };
    const item = value as Record<string, unknown>;
    if (!Object.keys(item).every((key) => IMPORT_MESSAGE_KEYS.has(key))) return { ok: false, error: "champ_interdit" };
    const externalKey = typeof item.external_key === "string" ? item.external_key : "";
    if (!IMPORT_EXTERNAL_KEY.test(externalKey)) return { ok: false, error: "cle_invalide" };
    if (keys.has(externalKey)) return { ok: false, error: "cle_dupliquee" };
    keys.add(externalKey);
    const side = item.side;
    if (side !== "leo" && side !== "agent") return { ok: false, error: "cote_invalide" };
    const text = typeof item.body === "string" ? item.body.trim() : "";
    if (!text || text.length > CHAT_MAX_BODY) return { ok: false, error: "corps_invalide" };
    const created = typeof item.created_at === "string" ? item.created_at : "";
    const time = Date.parse(created);
    if (!ISO_DATE.test(created) || !Number.isFinite(time)) return { ok: false, error: "date_invalide" };
    const rawFiles = item.attachments ?? [];
    if (!Array.isArray(rawFiles) || rawFiles.length > CHAT_MAX_ATTACHMENTS) return { ok: false, error: "liste_invalide" };
    const files: ChatInlineFile[] = [];
    for (const entry of rawFiles) {
      const parsed = parseInlineFile(entry);
      if (!parsed.ok) return parsed;
      files.push(parsed.report);
      inlineBytes += parsed.report.size;
    }
    if (inlineBytes > CHAT_MAX_INLINE_BYTES) return { ok: false, error: "fichier_trop_gros" };
    // « qg_signal: » en tête piloterait la scène : un texte importé n'est jamais un signal.
    const masked = maskImportedText(text).replace(/^qg_signal:/i, "qg signal:").slice(0, CHAT_MAX_BODY);
    messages.push({
      externalKey,
      side,
      body: masked,
      createdAt: new Date(time).toISOString(),
      // Un message retiré pour ses notes n'emporte pas ses fichiers.
      files: masked === IMPORT_GRADES_MASK ? [] : files,
    });
  }
  return { ok: true, report: { agentId, messages } };
}

/** Seul le token de Grok Bot importe des conversations. */
function canImportChat(agentKey: string): boolean {
  return agentKey === "70db99e2-8381-45a5-8a2c-166aba0f54ec";
}

/* --- Fin import --- */

/*
 * Écrit les messages importés, sans jamais doubler : clé externe déjà connue → mise à jour ;
 * message identique déjà passé par le QG (± 15 min) → ignoré. Aucun n'est à livrer par le relais.
 */
async function applyChatImport(
  // deno-lint-ignore no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  worldId: string,
  command: ChatImport,
  grokThread: boolean,
) {
  const failed = { ok: false as const };
  const agentId = command.agentId;
  const table = grokThread ? "leo_messages" : "agent_messages";
  const column = grokThread ? "body" : "content";
  const now = new Date().toISOString();
  const counts = { inserted: 0, updated: 0, unchanged: 0, skipped_duplicates: 0, conflicts: 0 };
  const sideOf = (row: Row) =>
    (grokThread ? row.kind === "grok_reply" : row.role !== "user") ? "agent" : "leo";

  const { data: existing, error: readError } = await supabase
    .from(table)
    .select("*")
    .eq("world_id", worldId)
    .in("external_key", command.messages.map((message) => message.externalKey));
  if (readError) return failed;
  const known = new Map(((existing ?? []) as Row[]).map((row) => [String(row.external_key), row]));

  // Messages passés par le QG autour des nouveaux venus.
  const natives: Array<{ side: string; body: string; time: number }> = [];
  const times = command.messages.filter((m) => !known.has(m.externalKey)).map((m) => Date.parse(m.createdAt));
  if (times.length > 0) {
    const from = new Date(Math.min(...times) - IMPORT_DUPLICATE_WINDOW_MS).toISOString();
    const to = new Date(Math.max(...times) + IMPORT_DUPLICATE_WINDOW_MS).toISOString();
    const near = (source: string) =>
      supabase
        .from(source)
        .select("*")
        .eq("world_id", worldId)
        .eq("imported", false)
        .gte("created_at", from)
        .lte("created_at", to)
        .limit(1000);
    const add = (row: Row, side: string, text: unknown) =>
      natives.push({ side, body: normalizeImportBody(String(text ?? "")), time: Date.parse(String(row.created_at)) });
    if (grokThread) {
      const { data, error } = await near("leo_messages").eq("target", "grok-bot").in("kind", ["chat", "grok_reply"]);
      if (error) return failed;
      for (const row of (data ?? []) as Row[]) add(row, sideOf(row), row.body);
    } else {
      const [mine, leo] = await Promise.all([
        near("agent_messages").eq("agent_id", agentId),
        near("leo_messages").eq("target_agent_id", agentId).in("kind", ["chat", "answer", "instruction"]),
      ]);
      if (mine.error || leo.error) return failed;
      const mirrored = new Set<string>();
      for (const row of (mine.data ?? []) as Row[]) {
        if (row.leo_message_id) mirrored.add(String(row.leo_message_id));
        add(row, sideOf(row), row.content);
      }
      // Réponses au bureau et consignes vocales : sans miroir dans agent_messages.
      for (const row of (leo.data ?? []) as Row[]) if (!mirrored.has(String(row.id))) add(row, "leo", row.body);
    }
  }

  for (const message of command.messages) {
    const old = known.get(message.externalKey);
    let messageId = "";
    if (old) {
      const sameThread = grokThread ? old.target === "grok-bot" : old.agent_id === agentId;
      if (!sameThread || sideOf(old) !== message.side) {
        counts.conflicts += 1;
        continue;
      }
      messageId = String(old.id);
      if (old[column] === message.body && Date.parse(String(old.created_at)) === Date.parse(message.createdAt)) {
        counts.unchanged += 1;
      } else {
        const { error } = await supabase
          .from(table)
          .update({ [column]: message.body, created_at: message.createdAt })
          .eq("id", messageId);
        if (error) return failed;
        counts.updated += 1;
      }
    } else {
      const text = normalizeImportBody(message.body);
      const time = Date.parse(message.createdAt);
      let twin = -1;
      let gap = IMPORT_DUPLICATE_WINDOW_MS + 1;
      natives.forEach((native, index) => {
        const distance = Math.abs(native.time - time);
        if (native.side === message.side && native.body === text && distance < gap) {
          twin = index;
          gap = distance;
        }
      });
      if (twin >= 0) {
        // Un message du QG n'absorbe qu'un seul import.
        natives.splice(twin, 1);
        counts.skipped_duplicates += 1;
        continue;
      }
      messageId = crypto.randomUUID();
      const shared = {
        id: messageId,
        world_id: worldId,
        created_at: message.createdAt,
        external_key: message.externalKey,
        imported: true,
      };
      const { error } = await supabase.from(table).insert(
        grokThread
          ? {
              ...shared,
              target_agent_id: null,
              target: "grok-bot",
              kind: message.side === "leo" ? "chat" : "grok_reply",
              body: message.body,
              delivered_at: now,
            }
          : {
              ...shared,
              agent_id: agentId,
              role: message.side === "leo" ? "user" : "assistant",
              content: message.body,
              source: "import",
            },
      );
      // Même clé écrite entre-temps par un autre envoi : ses fichiers sont les siens.
      if (error?.code === "23505") {
        counts.unchanged += 1;
        continue;
      }
      if (error) return failed;
      counts.inserted += 1;
    }

    if (message.files.length === 0) continue;
    const { data: attached, error: listError } = await supabase
      .from("chat_attachments")
      .select("file_name")
      .eq("world_id", worldId)
      .eq("message_table", table)
      .eq("message_id", messageId);
    if (listError) return failed;
    const names = new Set(((attached ?? []) as Row[]).map((row) => String(row.file_name)));
    const bucket = supabase.storage.from(CHAT_BUCKET);
    for (const file of message.files) {
      if (names.has(file.name)) continue;
      const id = crypto.randomUUID();
      const path = `${worldId}/${agentId}/${id}-${storageName(file.name)}`;
      const bytes = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0));
      const { error: uploadError } = await bucket.upload(path, bytes, { contentType: file.mime });
      if (uploadError) return failed;
      const { error } = await supabase.from("chat_attachments").insert({
        id,
        world_id: worldId,
        message_table: table,
        message_id: messageId,
        thread_agent_id: agentId,
        uploader: message.side === "leo" ? "leo" : agentId,
        storage_path: path,
        file_name: file.name,
        mime: file.mime,
        size_bytes: bytes.length,
        created_at: message.createdAt,
      });
      if (error) {
        await bucket.remove([path]);
        return failed;
      }
    }
  }
  return { ok: true as const, counts };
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

  if (record.type === "team_sync") {
    if (!INBOX_WRITERS.has(String(agent.external_id)) && !INBOX_WRITERS.has(String(agent.id))) {
      return json({ error: "agent_interdit" }, 403);
    }
    // Loaded on demand, so the rest of the function stays a single file.
    const { handleTeamSync } = await import("./team.ts");
    const result = await handleTeamSync(supabase, actor.worldId, record, observedAt);
    if (result.status === 200) await touchToken();
    return json(result.body, result.status);
  }

  if (record.type === "chat_import") {
    if (!canImportChat(String(agent.external_id)) && !canImportChat(String(agent.id))) {
      return json({ error: "agent_interdit" }, 403);
    }
    const parsed = validateChatImportPayload(record);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const { data: thread } = await supabase
      .from("agents")
      .select("id, external_id")
      .eq("id", parsed.report.agentId)
      .eq("world_id", tokenRow.world_id)
      .maybeSingle();
    if (!thread) return json({ error: "agent_inconnu" }, 404);
    const grokThread = canImportChat(String(thread.external_id)) || canImportChat(String(thread.id));
    const result = await applyChatImport(supabase, actor.worldId, parsed.report, grokThread);
    if (!result.ok) return json({ error: "write_failed" }, 500);
    await touchToken();
    return json({ ok: true, ...result.counts });
  }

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
    if (result.missing) return json({ error: "introuvable" }, 404);
    await supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);
    return json({ ok: true, count: result.count, ...(result.ignored ? { ignored: result.ignored } : {}) });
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
