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

const ALLOWED_KEYS = new Set(["agent", "status", "summary", "link", "idempotency_key"]);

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
  idempotencyKey: string | null;
};

export type IngestValidation =
  | { ok: true; report: IngestReport }
  | { ok: false; error: string };

function sensitive(value: string): boolean {
  return SENSITIVE_TEXT.some((pattern) => pattern.test(value));
}

export function validateIngestPayload(body: unknown): IngestValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "payload_invalide" };
  }
  const record = body as Record<string, unknown>;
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

  let link: string | null = null;
  if (record.link != null && record.link !== "") {
    if (typeof record.link !== "string") return { ok: false, error: "lien_invalide" };
    const raw = record.link.trim();
    if (raw.length > 500) return { ok: false, error: "lien_invalide" };
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { ok: false, error: "lien_invalide" };
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { ok: false, error: "lien_invalide" };
    }
    if (sensitive(raw)) return { ok: false, error: "donnee_sensible" };
    link = parsed.toString();
  }

  let idempotencyKey: string | null = null;
  if (record.idempotency_key != null && record.idempotency_key !== "") {
    if (typeof record.idempotency_key !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(record.idempotency_key)) {
      return { ok: false, error: "idempotence_invalide" };
    }
    idempotencyKey = record.idempotency_key;
  }

  return {
    ok: true,
    report: { agent, status, statusCode, summary, link, idempotencyKey },
  };
}

export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
