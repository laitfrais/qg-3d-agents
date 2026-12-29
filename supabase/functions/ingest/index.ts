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
const INBOX_SOURCES = new Set(["slack", "discord", "whatsapp", "autre"]);
const EXTERNAL_KEY = /^[A-Za-z0-9._:\/#@=+-]{1,200}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;
const INBOX_MAX_ITEMS = 100;
const INBOX_MAX_KEYS = 500;
// Chat permalinks carry long numeric ids (Discord snowflakes) that look like card numbers.
const CHAT_HOSTS = /(^|\.)(discord\.com|discordapp\.com|discordapp\.net|slack\.com|slack-edge\.com)$/;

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
