/** Validation stricte des rapports d'agents. Aucune donnée sensible. */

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
const GROK_KEYS = new Set(["type", "in_reply_to", "body"]);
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

export type IngestGrokReply = {
  inReplyTo: string;
  body: string;
};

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

export function validateGrokReplyPayload(body: unknown): { ok: true; report: IngestGrokReply } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!GROK_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return { ok: false, error: "champ_interdit" };
  }
  const inReplyTo = typeof record.in_reply_to === "string" ? record.in_reply_to.trim() : "";
  if (!UUID.test(inReplyTo)) return { ok: false, error: "reponse_invalide" };
  const text = typeof record.body === "string" ? record.body.trim() : "";
  if (!text || text.length > 4000) return { ok: false, error: "corps_invalide" };
  if (sensitive(text)) return { ok: false, error: "donnee_sensible" };
  return { ok: true, report: { inReplyTo, body: text } };
}

export function validateIngestPayload(body: unknown): IngestValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "payload_invalide" };
  }
  const record = body as Record<string, unknown>;
  if (record.type === "validation" || record.type === "grok_reply") {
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
