import { requireIdentity } from "../../../../cursor/identity";
import { getServiceClient, resolveWorldId, supabaseConfigured } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  if (!supabaseConfigured()) {
    return Response.json({ error: "demo" }, { status: 409 });
  }
  const supabase = getServiceClient();
  if (!supabase) return Response.json({ error: "supabase_indisponible" }, { status: 503 });
  const worldId = await resolveWorldId(supabase);
  if (!worldId) return Response.json({ error: "monde_introuvable" }, { status: 503 });

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      send("ready", { worldId });

      const channel = supabase
        .channel(`qg-server-${worldId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "agent_state", filter: `world_id=eq.${worldId}` },
          (payload) => send("state", payload.new ?? {}),
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "agent_messages", filter: `world_id=eq.${worldId}` },
          (payload) => send("message", payload.new ?? {}),
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "validations", filter: `world_id=eq.${worldId}` },
          () => send("refresh", { reason: "validation" }),
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "leo_messages", filter: `world_id=eq.${worldId}` },
          () => send("refresh", { reason: "leo_message" }),
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "events", filter: `world_id=eq.${worldId}` },
          () => send("refresh", { reason: "event" }),
        )
        .subscribe();

      // Its own channel: a missing table (migration not applied yet) must not break the others.
      const inboxChannel = supabase
        .channel(`qg-server-inbox-${worldId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "inbox_items", filter: `world_id=eq.${worldId}` },
          () => send("refresh", { reason: "inbox" }),
        )
        .subscribe();

      // Same for the team: its table comes with its own migration.
      const teamChannel = supabase
        .channel(`qg-server-team-${worldId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "team_members", filter: `world_id=eq.${worldId}` },
          () => send("refresh", { reason: "team" }),
        )
        .subscribe();

      // Canal à part, comme ci-dessus : la table n'existe qu'après la migration chat.
      const chatChannel = supabase
        .channel(`qg-server-chat-${worldId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "chat_attachments", filter: `world_id=eq.${worldId}` },
          () => send("chat", { reason: "attachment" }),
        )
        .subscribe();

      const heartbeat = setInterval(() => send("ping", { t: Date.now() }), 15000);
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        void supabase.removeChannel(channel);
        void supabase.removeChannel(inboxChannel);
        void supabase.removeChannel(chatChannel);
        void supabase.removeChannel(teamChannel);
        try {
          controller.close();
        } catch {
          // The client may already have dropped the stream.
        }
      };
      request.signal.addEventListener("abort", close);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "private, no-store",
      connection: "keep-alive",
    },
  });
}
