"use client";

import { useQgStore } from "@/lib/store";
import { ChatPanel } from "./chat/ChatPanel";

/** Fiche d'un agent (ou de Grok Bot) : sa conversation. Un panneau neuf par destinataire. */
export function AgentDrawer() {
  const agentId = useQgStore((state) => state.selectedAgentId);
  return agentId ? <ChatPanel key={agentId} agentId={agentId} /> : null;
}
