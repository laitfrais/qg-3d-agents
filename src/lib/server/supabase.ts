import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC } from "@/lib/supabase-public";

export function supabaseUrl(): string {
  return process.env.SUPABASE_URL?.trim() || SUPABASE_PUBLIC.url;
}

export function supabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

export function getServiceClient(): SupabaseClient | null {
  if (!supabaseConfigured()) return null;
  // Les clés `sb_secret_...` ne sont pas des JWT : on les passe telles quelles à supabase-js.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  return createClient(supabaseUrl(), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let cachedWorldId = "";

export async function resolveWorldId(client: SupabaseClient): Promise<string> {
  const explicit = process.env.QG_WORLD_ID?.trim() || process.env.NEXT_PUBLIC_WORLD_ID?.trim() || "";
  if (explicit) return explicit;
  if (cachedWorldId) return cachedWorldId;
  const { data } = await client.from("worlds").select("id").eq("slug", "qg-3d").maybeSingle();
  cachedWorldId = data?.id ? String(data.id) : "";
  return cachedWorldId;
}

export function staleHours(): number {
  const raw = Number(process.env.QG_STALE_HOURS ?? "4");
  if (!Number.isFinite(raw) || raw <= 0) return 4;
  return Math.min(72, raw);
}
