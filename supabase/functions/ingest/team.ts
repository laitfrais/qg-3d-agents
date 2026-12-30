// `team_sync` : la liste complète de l'équipe. Isolé du reste de l'ingestion.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { validateTeamSync } from "./team-validate.ts";

export async function handleTeamSync(
  supabase: SupabaseClient,
  worldId: string,
  body: unknown,
  observedAt: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = validateTeamSync(body);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const failed = { status: 500, body: { error: "write_failed" } };

  const rows = parsed.value.map((row) => ({ ...row, world_id: worldId, updated_at: observedAt }));
  const { error } = await supabase.from("team_members").upsert(rows, { onConflict: "world_id,handle,project" });
  if (error) return failed;

  // Après l'écriture seulement : un échec ne vide jamais l'équipe.
  const keep = new Set(rows.map((row) => `${row.handle}::${row.project}`));
  const { data, error: readError } = await supabase.from("team_members").select("id, handle, project").eq("world_id", worldId);
  if (readError) return failed;
  const stale = (data ?? []).filter((row) => !keep.has(`${row.handle}::${row.project}`)).map((row) => row.id);
  if (stale.length > 0) {
    const { error: deleteError } = await supabase.from("team_members").delete().eq("world_id", worldId).in("id", stale);
    if (deleteError) return failed;
  }
  return { status: 200, body: { ok: true, count: rows.length, removed: stale.length } };
}
