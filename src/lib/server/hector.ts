import type { getServiceClient } from "./supabase";

const HECTOR_ID = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";

/** Hector alimente « Ils attendent ta réponse » : ses demandes passent par le relais. */
export async function findHectorId(
  supabase: NonNullable<ReturnType<typeof getServiceClient>>,
  worldId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("agents")
    .select("id")
    .eq("world_id", worldId)
    .eq("external_id", HECTOR_ID)
    .maybeSingle();
  return data ? String(data.id) : null;
}
