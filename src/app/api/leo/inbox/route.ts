import { requireIdentity } from "../../../../../cursor/identity";
import { INBOX_ACTIONS, SNOOZE_OPTIONS, snoozeUntil, type InboxAction, type SnoozeOption } from "@/lib/inbox";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  const action = body?.action as InboxAction;
  const snooze = body?.snooze as SnoozeOption;
  if (!id || !INBOX_ACTIONS.includes(action) || (action === "snooze" && !SNOOZE_OPTIONS.includes(snooze))) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  if (!supabaseConfigured()) return Response.json({ ok: true, demo: true });
  if (!UUID.test(id)) return Response.json({ error: "payload_invalide" }, { status: 400 });
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const changes: Record<string, unknown> =
    action === "dismiss" || action === "restore"
      ? { needs_reply: action === "restore", triage_override: action === "restore" ? "restored" : "dismissed" }
      : action === "pin" || action === "unpin"
      ? { pinned: action === "pin" }
      : action === "answered"
        ? { status: "answered", snooze_until: null }
        : action === "unsnooze"
          ? { status: "pending", snooze_until: null }
          : { status: "snoozed", snooze_until: snoozeUntil(snooze) };

  let query = supabase
    .from("inbox_items")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("world_id", worldId)
    .eq("id", id);
  // Snoozing must never bring back someone already answered.
  if (action === "snooze" || action === "unsnooze") query = query.neq("status", "answered");
  const { data, error } = await query.select("id");
  if (error) return Response.json({ error: "write_failed" }, { status: 500 });
  if (!data?.length) return Response.json({ error: "introuvable" }, { status: 404 });
  return Response.json({ ok: true });
}
