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
const GROK_KEYS = new Set(["type", "in_reply_to", "body"]);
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

  const body = await request.json().catch(() => null);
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

  if (record.type === "grok_reply") {
    for (const key of Object.keys(record)) {
      if (!GROK_KEYS.has(key) || FORBIDDEN_KEY.test(key)) return json({ error: "champ_interdit" }, 400);
    }
    if (agent.external_id !== GROK_BOT_ID && agent.id !== GROK_BOT_ID) return json({ error: "agent_interdit" }, 403);
    const inReplyTo = typeof record.in_reply_to === "string" ? record.in_reply_to.trim() : "";
    const text = typeof record.body === "string" ? record.body.trim() : "";
    if (!UUID.test(inReplyTo)) return json({ error: "reponse_invalide" }, 400);
    if (!text || text.length > 4000 || sensitive(text)) return json({ error: "corps_invalide" }, 400);
    const { error } = await supabase.from("leo_messages").insert({
      world_id: tokenRow.world_id,
      target_agent_id: null,
      target: "grok-bot",
      kind: "grok_reply",
      related_id: inReplyTo,
      body: text,
    });
    if (error) return json({ error: "write_failed" }, 500);
    await supabase.from("agent_tokens").update({ last_used_at: observedAt }).eq("id", tokenRow.id);
    return json({ ok: true });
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
