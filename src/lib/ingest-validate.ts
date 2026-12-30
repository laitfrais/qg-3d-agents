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

export function sensitive(value: string): boolean {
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
  context_summary?: string;
  reply_draft?: string;
  needs_reply?: boolean;
  triage_reason?: string;
  history?: HistoryMessage[];
};

export type InboxTarget = { externalKey: string } | { itemId: string };

export type InboxCommand =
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

export type HistoryMessage = { author: string; from_leo: boolean; text: string; sent_at: string };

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
export function isPureAcknowledgement(text: string): boolean {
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
export function reopens(old: StoredItem, receivedAt: string): boolean {
  return old?.status === "answered" && Date.parse(receivedAt) > Date.parse(String(old.received_at));
}

/** Colonnes de triage à écrire, ou null. Le choix de Léo (triage_override) n'est jamais touché. */
export function triagePatch(old: StoredItem, item: InboxEntry): Record<string, unknown> | null {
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
export function upsertDraftPatch(old: StoredItem, item: InboxEntry): Record<string, unknown> | null {
  if (!item.reply_draft || item.reply_draft === old?.reply_agent_draft) return null;
  // Un texte validé ou envoyé ne bouge pas sur une simple resynchronisation.
  const locked = old?.reply_status === "validated" || old?.reply_status === "sent";
  if (locked && !reopens(old, item.received_at)) return null;
  return draftColumns(old, item.reply_draft);
}

export function draftColumns(old: StoredItem, draft: string): Record<string, unknown> {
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
export function reopenColumns(old: StoredItem): Record<string, unknown> {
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

/* --- Import de conversations (chat_import) --- */

const IMPORT_KEYS = new Set(["type", "agent_id", "messages"]);
const IMPORT_MESSAGE_KEYS = new Set(["external_key", "side", "body", "created_at", "attachments"]);
const IMPORT_EXTERNAL_KEY = /^[A-Za-z0-9:_.\-]{1,200}$/;
export const IMPORT_MAX_MESSAGES = 50;
export const IMPORT_DUPLICATE_WINDOW_MS = 15 * 60_000;
export const IMPORT_MASK = "[masqué]";
export const IMPORT_GRADES_MASK = "[message masqué : notes d'étudiants]";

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
export function hasStudentGrades(text: string): boolean {
  const lines = text.split("\n");
  if (lines.some((line) => HAS_GRADE.test(line) && NAMED_GRADE.some((pattern) => pattern.test(line)))) return true;
  // Tableau : en-tête « Note » puis lignes « | Nom | 14 | ».
  const header = lines.some((line) => /\|.*\b(?:notes?|moyennes?)\b.*\||\|.*\/[ \t]*20.*\|/i.test(line));
  const row = new RegExp(`\\|[ \\t*_]*${NAME}[^|]*\\|(?:[^|]*\\|)*?[ \\t*_]*\\d{1,2}(?:[.,]\\d+)?[ \\t*_]*(?:\\/[ \\t]*20)?[ \\t*_]*\\|`, "u");
  return header && lines.some((line) => row.test(line));
}

/** Texte importé : secrets et coordonnées bancaires remplacés, notes nominatives retirées. */
export function maskImportedText(text: string): string {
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
export function normalizeImportBody(text: string): string {
  return maskImportedText(text).replace(/\s+/g, " ").trim();
}

export type ImportMessage = {
  externalKey: string;
  side: "leo" | "agent";
  body: string;
  createdAt: string;
  files: ChatInlineFile[];
};

export type ChatImport = { agentId: string; messages: ImportMessage[] };

export function validateChatImportPayload(body: unknown): Checked<ChatImport> {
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
export function canImportChat(agentKey: string): boolean {
  return agentKey === "70db99e2-8381-45a5-8a2c-166aba0f54ec";
}

/* --- Fin import --- */
