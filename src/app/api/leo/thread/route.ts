import { agentInWorld, chatContext, loadThread } from "@/lib/server/chat";

export async function GET(request: Request) {
  const context = await chatContext(request);
  if (context instanceof Response) return context;

  const headers = { "cache-control": "private, no-store" };
  const agentId = new URL(request.url).searchParams.get("agentId") ?? "";
  if (!agentId) return Response.json({ error: "payload_invalide" }, { status: 400 });
  if (context === "demo") return Response.json({ demo: true, messages: [] }, { headers });
  if (!(await agentInWorld(context, agentId))) return Response.json({ error: "agent_inconnu" }, { status: 404 });

  const messages = await loadThread(context, agentId);
  if (!messages) return Response.json({ error: "lecture_impossible" }, { status: 503 });
  return Response.json({ demo: false, messages }, { headers });
}
