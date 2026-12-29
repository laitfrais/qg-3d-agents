// Edge Function d'ingestion du QG 3D.
// Déploiement : supabase functions deploy ingest
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const SCOPES: Record<string, string> = {
  "agent.state": "agent.state",
  "metric.point": "metric.point",
  "chat.message": "chat.message",
  chat_mirror: "chat.message",
  chat_user: "chat.message",
  upload_image: "chat.message",
  upload_peer_file: "chat.message",
  prepare_peer_upload: "chat.message",
  sign_peer_file: "chat.message",
  "live.upsert": "metric.point",
};

const SAFE_ID = /^[a-zA-Z0-9._:-]{1,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_KEY = /^[a-zA-Z0-9._:-]{1,64}$/;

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

function normalizeStatus(status: string | undefined): string {
  if (status === "idle" || status === "offline") return "waiting_work";
  if (status === "waiting_work" || status === "working" || status === "on_break" || status === "needs_input" || status === "done" || status === "error") {
    return status;
  }
  return "waiting_work";
}

function isSignal(content: string): boolean {
  const trimmed = content.trim();
  return trimmed.startsWith("[peer_contact]") || trimmed.startsWith("[npc_action]") || trimmed.startsWith("[global_meeting]");
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return json({ error: "unauthorized" }, 401);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );
  const keyHash = await sha256Hex(token);
  const { data: keyRow } = await supabase
    .from("ingest_keys")
    .select("id, world_id, scopes, revoked_at")
    .eq("key_hash", keyHash)
    .maybeSingle();
  if (!keyRow || keyRow.revoked_at) return json({ error: "unauthorized" }, 401);

  await supabase.from("ingest_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyRow.id);

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return json({ error: "invalid_json" }, 400);

  const action = String(body.action ?? body.type ?? "");
  const needed = SCOPES[action] ?? SCOPES[String(body.type ?? "")];
  const scopes = (keyRow.scopes ?? []) as string[];
  if (!needed || !scopes.includes(needed)) return json({ error: "forbidden_scope" }, 403);

  const worldId = String(keyRow.world_id);
  const idempotency = typeof body.idempotency_key === "string" ? body.idempotency_key : null;
  if (idempotency) {
    const { data: existing } = await supabase
      .from("events")
      .select("id")
      .eq("world_id", worldId)
      .eq("idempotency_key", idempotency)
      .maybeSingle();
    if (existing) return json({ ok: true, deduplicated: true });
  }

  async function resolveAgent(): Promise<{ id: string } | null> {
    if (typeof body.agent_id === "string") {
      const agentId = body.agent_id.trim();
      if (!SAFE_ID.test(agentId)) return null;
      if (UUID.test(agentId)) {
        const { data } = await supabase
          .from("agents")
          .select("id")
          .eq("world_id", worldId)
          .eq("id", agentId)
          .maybeSingle();
        if (data) return data;
      }
      const { data } = await supabase
        .from("agents")
        .select("id")
        .eq("world_id", worldId)
        .eq("external_id", agentId)
        .maybeSingle();
      if (data) return data;
    }
    const provider = typeof body.provider === "string" ? body.provider.trim() : null;
    const externalId = typeof body.external_id === "string" ? body.external_id.trim() : null;
    if (!provider || !externalId || !SAFE_ID.test(provider) || !SAFE_ID.test(externalId)) return null;
    const { data } = await supabase
      .from("agents")
      .select("id")
      .eq("world_id", worldId)
      .eq("provider", provider)
      .eq("external_id", externalId)
      .maybeSingle();
    return data;
  }

  async function writeState(agentId: string, status: string, summary: string, reason: string, ttlMin?: number) {
    const normalized = normalizeStatus(status);
    const expires = ttlMin ? new Date(Date.now() + ttlMin * 60_000).toISOString() : null;
    await supabase.from("agent_state").upsert({
      agent_id: agentId,
      world_id: worldId,
      status: normalized,
      needs_input: normalized === "needs_input",
      summary,
      reason,
      source: String(body.source ?? "qg-report"),
      observed_at: new Date().toISOString(),
      expires_at: expires,
      seen_at: new Date().toISOString(),
    });
    await supabase.from("events").insert({
      world_id: worldId,
      agent_id: agentId,
      kind: "agent.state",
      payload: { status: normalized, summary, reason },
      source: String(body.source ?? "qg-report"),
      idempotency_key: idempotency,
    });
  }

  if (action === "agent.state" || body.type === "agent.state") {
    const agent = await resolveAgent();
    if (!agent) return json({ error: "agent_inconnu" }, 404);
    await writeState(
      agent.id,
      String(body.status ?? "waiting_work"),
      String(body.summary ?? ""),
      String(body.reason ?? ""),
      typeof body.ttl_min === "number" ? body.ttl_min : undefined,
    );
    return json({ ok: true });
  }

  if (action === "live.upsert" || body.type === "live.upsert") {
    const key = String(body.key ?? "");
    if (!SAFE_KEY.test(key)) return json({ error: "cle_invalide" }, 400);
    const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      ? body.payload
      : {};
    const { error } = await supabase.from("live_data").upsert({
      world_id: worldId,
      key,
      payload,
      updated_at: new Date().toISOString(),
    });
    if (error) return json({ error: "write_failed" }, 500);
    return json({ ok: true });
  }

  if (action === "metric.point" || body.type === "metric.point") {
    const metricKey = String(body.metric_key ?? "");
    if (!SAFE_KEY.test(metricKey)) return json({ error: "metric_inconnue" }, 404);
    const { data: metric } = await supabase
      .from("metrics")
      .select("id")
      .eq("world_id", worldId)
      .eq("metric_key", metricKey)
      .maybeSingle();
    if (!metric) return json({ error: "metric_inconnue" }, 404);
    await supabase.from("metric_points").insert({
      metric_id: metric.id,
      world_id: worldId,
      value: Number(body.value ?? 0),
    });
    await supabase.from("events").insert({
      world_id: worldId,
      kind: "metric.point",
      payload: { metric_key: metricKey, value: body.value },
      source: "qg-report",
      idempotency_key: idempotency,
    });
    return json({ ok: true });
  }

  if (action === "upload_image") {
    const mime = String(body.mime ?? "");
    const raw = String(body.data_base64 ?? "");
    if (!IMAGE_TYPES.has(mime)) return json({ error: "type_image" }, 400);
    const bytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    if (bytes.byteLength > 10 * 1024 * 1024) return json({ error: "trop_volumineux" }, 400);
    const name = String(body.name ?? "image").replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${worldId}/${crypto.randomUUID()}-${name}`;
    const { error } = await supabase.storage.from("chat-images").upload(path, bytes, { contentType: mime });
    if (error) return json({ error: "upload_failed" }, 500);
    const { data } = supabase.storage.from("chat-images").getPublicUrl(path);
    return json({ ok: true, url: data.publicUrl, path });
  }

  if (action === "prepare_peer_upload") {
    const name = String(body.name ?? "file").replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${worldId}/${crypto.randomUUID()}-${name}`;
    const { data, error } = await supabase.storage.from("peer-files").createSignedUploadUrl(path);
    if (error) return json({ error: "sign_failed" }, 500);
    return json({ ok: true, path, signedUrl: data.signedUrl, token: data.token });
  }

  if (action === "upload_peer_file") {
    const raw = String(body.data_base64 ?? "");
    const bytes = Uint8Array.from(atob(raw), (char) => char.charCodeAt(0));
    if (bytes.byteLength > 25 * 1024 * 1024) return json({ error: "trop_volumineux" }, 400);
    const name = String(body.name ?? "file").replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${worldId}/${crypto.randomUUID()}-${name}`;
    const { error } = await supabase.storage.from("peer-files").upload(path, bytes, {
      contentType: String(body.mime ?? "application/octet-stream"),
    });
    if (error) return json({ error: "upload_failed" }, 500);
    return json({ ok: true, path });
  }

  if (action === "sign_peer_file") {
    const path = String(body.path ?? "");
    if (!path.startsWith(`${worldId}/`)) return json({ error: "chemin_invalide" }, 400);
    const { data, error } = await supabase.storage.from("peer-files").createSignedUrl(path, 72 * 3600);
    if (error) return json({ error: "sign_failed" }, 500);
    return json({ ok: true, url: data.signedUrl });
  }

  if (action === "chat_mirror" || action === "chat.message" || action === "chat_user" || body.type === "chat.message") {
    const agent = await resolveAgent();
    if (!agent) return json({ error: "agent_inconnu" }, 404);

    const inserts: Array<{ role: "user" | "assistant"; content: string }> = [];
    if (action === "chat_mirror") {
      if (typeof body.user_message === "string" && body.user_message.trim()) {
        inserts.push({ role: "user", content: body.user_message });
      }
      if (typeof body.assistant_message === "string" && body.assistant_message.trim()) {
        inserts.push({ role: "assistant", content: body.assistant_message });
      }
    } else {
      inserts.push({
        role: body.role === "user" ? "user" : "assistant",
        content: String(body.content ?? ""),
      });
    }

    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    let deduplicated = false;
    const ids: string[] = [];
    for (const item of inserts) {
      const recent = !isSignal(item.content) && attachments.length === 0;
      if (recent) {
        const since = new Date(Date.now() - 120_000).toISOString();
        const { data: dup } = await supabase
          .from("agent_messages")
          .select("id")
          .eq("agent_id", agent.id)
          .eq("role", item.role)
          .eq("content", item.content)
          .gte("created_at", since)
          .limit(1);
        if (dup && dup.length > 0) {
          deduplicated = true;
          continue;
        }
      }
      const { data: inserted } = await supabase
        .from("agent_messages")
        .insert({
          world_id: worldId,
          agent_id: agent.id,
          role: item.role,
          content: item.content,
          source: String(body.source ?? "qg-report"),
          attachments,
        })
        .select("id")
        .single();
      if (inserted?.id) ids.push(inserted.id);
    }

    if (typeof body.status === "string") {
      await writeState(agent.id, body.status, String(body.summary ?? ""), String(body.reason ?? ""));
    } else if (idempotency) {
      await supabase.from("events").insert({
        world_id: worldId,
        agent_id: agent.id,
        kind: "chat.message",
        payload: { ids },
        source: String(body.source ?? "qg-report"),
        idempotency_key: idempotency,
      });
    }

    return json({ ok: true, deduplicated, ids, id: ids[0] ?? null });
  }

  return json({ error: "action_inconnue" }, 400);
});
