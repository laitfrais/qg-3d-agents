import { requireIdentity } from "../../../../../cursor/identity";
import { REPLY_ACTIONS, type ReplyAction } from "@/lib/inbox";
import { requestInboxReply } from "@/lib/server/inbox-reply";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const action = body?.action as ReplyAction;
  const revision = body?.revision;
  if (!id || !REPLY_ACTIONS.includes(action) || typeof revision !== "number" || !Number.isInteger(revision)) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  if (!supabaseConfigured()) return Response.json({ ok: true, demo: true });
  if (!UUID.test(id)) return Response.json({ error: "payload_invalide" }, { status: 400 });
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const result = await requestInboxReply(supabase, worldId, id, {
    action,
    revision,
    // Le texte validé part tel quel, seules les fins de ligne sont unifiées.
    text: typeof body?.text === "string" ? body.text.replace(/\r\n?/g, "\n") : undefined,
    instruction: typeof body?.instruction === "string" ? body.instruction : undefined,
  });
  return Response.json(result.body, { status: result.status });
}
