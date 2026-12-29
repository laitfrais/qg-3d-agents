import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverWebhook, webhookTargetSafe } from "./webhook";

export type WebhookResult = { delivered: boolean; reason?: "timeout"; fallback?: true };

/** Pousse un message de Léo vers le webhook de l'agent (ou le relais de secours), s'il y en a un. */
export async function notifyAgent(
  supabase: SupabaseClient,
  worldId: string,
  agentId: string,
  payload: Record<string, unknown>,
): Promise<WebhookResult> {
  let webhook = process.env.WEBHOOK_FALLBACK_URL?.trim() ?? "";
  const { data } = await supabase
    .from("agent_webhooks")
    .select("url")
    .eq("world_id", worldId)
    .eq("agent_id", agentId)
    .maybeSingle();
  if (data?.url) webhook = String(data.url);

  if (!webhook || !(await webhookTargetSafe(webhook))) return { delivered: false };

  const direct = await deliverWebhook(webhook, payload);
  if (direct === "timeout") return { delivered: false, reason: "timeout" };
  if (direct !== "ok") {
    const fallback = process.env.WEBHOOK_FALLBACK_URL?.trim() ?? "";
    if (fallback && fallback !== webhook && (await webhookTargetSafe(fallback))) {
      return { delivered: (await deliverWebhook(fallback, payload)) === "ok", fallback: true };
    }
  }
  return { delivered: direct === "ok" };
}
