import { SEED_WORLD } from "@/lib/seed-world";
import { ingestKeyAuthorized } from "@/lib/server/auth";
import { getServiceClient, resolveWorldId } from "@/lib/server/supabase";
import { deliverWebhook, webhookTargetSafe } from "@/lib/server/webhook";
import { peerSendSchema } from "@/lib/types";

type DirectoryAgent = {
  id: string;
  name: string;
  zone: string;
  status: string;
  webhook: boolean;
};

function resolveAgent(query: string, agents: DirectoryAgent[]): DirectoryAgent | "ambiguous" | null {
  const needle = query.trim().toLowerCase();
  const exact = agents.filter((agent) => agent.id.toLowerCase() === needle || agent.name.toLowerCase() === needle);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return "ambiguous";
  const first = agents.filter((agent) => agent.name.toLowerCase().split(/\s+/)[0] === needle);
  if (first.length === 1) return first[0];
  if (first.length > 1) return "ambiguous";
  const prefix = agents.filter(
    (agent) => agent.name.toLowerCase().startsWith(needle) || agent.id.toLowerCase().startsWith(needle),
  );
  if (prefix.length === 1) return prefix[0];
  if (prefix.length > 1) return "ambiguous";
  const contains = agents.filter(
    (agent) => agent.name.toLowerCase().includes(needle) || agent.id.toLowerCase().includes(needle),
  );
  if (contains.length === 1) return contains[0];
  if (contains.length > 1) return "ambiguous";
  return null;
}

async function directory(): Promise<DirectoryAgent[]> {
  const supabase = getServiceClient();
  const resolvedWorld = supabase ? await resolveWorldId(supabase) : "";
  if (!supabase || !resolvedWorld) {
    return SEED_WORLD.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      zone: agent.zoneId,
      status: SEED_WORLD.states.find((state) => state.agentId === agent.id)?.status ?? "waiting_work",
      webhook: false,
    }));
  }
  const { data: agents } = await supabase.from("agents").select("id,name,zone_id,external_id").eq("world_id", resolvedWorld);
  const { data: states } = await supabase.from("agent_state").select("agent_id,status").eq("world_id", resolvedWorld);
  const { data: hooks } = await supabase.from("agent_webhooks").select("agent_id").eq("world_id", resolvedWorld);
  const hookSet = new Set((hooks ?? []).map((row) => String(row.agent_id)));
  return (agents ?? []).map((agent) => ({
    id: String(agent.external_id ?? agent.id),
    name: String(agent.name),
    zone: String(agent.zone_id ?? ""),
    status: String(states?.find((state) => state.agent_id === agent.id)?.status ?? "waiting_work"),
    webhook: hookSet.has(String(agent.id)),
  }));
}

export async function GET(request: Request) {
  if (!ingestKeyAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ agents: await directory() });
}

export async function POST(request: Request) {
  if (!ingestKeyAuthorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = peerSendSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "payload_invalide" }, { status: 400 });
  const hop = parsed.data.hop ?? 0;
  if (hop >= 4) return Response.json({ error: "hop_limit" }, { status: 409 });

  const agents = await directory();
  const target = resolveAgent(parsed.data.to, agents);
  if (target === "ambiguous") return Response.json({ error: "destinataire_ambigu" }, { status: 409 });
  if (!target) return Response.json({ error: "destinataire_inconnu" }, { status: 404 });

  const supabase = getServiceClient();
  const resolvedWorld = supabase ? await resolveWorldId(supabase) : "";
  if (supabase && resolvedWorld) {
    const { data: rows } = await supabase
      .from("agents")
      .select("id, external_id")
      .eq("world_id", resolvedWorld)
      .in("external_id", [target.id, parsed.data.from]);
    const idOf = (externalId: string) =>
      String(rows?.find((row) => row.external_id === externalId)?.id ?? externalId);
    await supabase.from("agent_messages").insert([
      {
        world_id: resolvedWorld,
        agent_id: idOf(target.id),
        role: "user",
        content: parsed.data.content,
        source: "qg3d-peer",
        attachments: [],
      },
      {
        world_id: resolvedWorld,
        agent_id: idOf(parsed.data.from),
        role: "assistant",
        content: `[peer_contact] ${JSON.stringify({
          from: parsed.data.from,
          to: [target.id],
          summary: parsed.data.content.slice(0, 140),
        })}`,
        source: "qg3d-peer",
        attachments: [],
      },
    ]);
  }

  const fallback = process.env.WEBHOOK_FALLBACK_URL?.trim() ?? "";
  if (fallback && (await webhookTargetSafe(fallback))) {
    const result = await deliverWebhook(fallback, {
      agent_id: target.id,
      message: parsed.data.content,
      hop: hop + 1,
      from: parsed.data.from,
    });
    if (result === "timeout") return Response.json({ ok: true, delivered: false, reason: "timeout" });
  }

  return Response.json({ ok: true, to: target.id, hop: hop + 1 });
}
