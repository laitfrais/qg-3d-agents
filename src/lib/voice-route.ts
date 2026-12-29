import type { AgentRecord } from "./types";

export type VoiceTarget =
  | { kind: "grok"; id: "grok-bot"; name: "Grok Bot" }
  | { kind: "agent"; id: string; name: string };

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function stripLeadingName(text: string): string {
  return text.replace(/^[\p{L}]+(?:\s+bot)?\s*[,:]?\s*/iu, "").trim() || text.trim();
}

export function routeVoice(
  transcript: string,
  agents: AgentRecord[],
  selectedAgentId: string | null,
  speakerId: string | null,
): { target: VoiceTarget; body: string } {
  const text = transcript.trim();
  const folded = fold(text);
  const named: Array<{ name: string; target: VoiceTarget }> = [
    { name: "grok bot", target: { kind: "grok", id: "grok-bot", name: "Grok Bot" } },
    { name: "grok", target: { kind: "grok", id: "grok-bot", name: "Grok Bot" } },
    ...agents.map((agent): { name: string; target: VoiceTarget } => ({
      name: fold(agent.name),
      target: { kind: "agent", id: agent.id, name: agent.name },
    })),
  ];
  named.sort((a, b) => b.name.length - a.name.length);

  for (const entry of named) {
    const prefix = new RegExp(`^${entry.name}\\b[,:]?\\s*`, "i");
    if (prefix.test(folded)) {
      return { target: entry.target, body: stripLeadingName(text) };
    }
  }

  if (selectedAgentId) {
    const selected = agents.find((agent) => agent.id === selectedAgentId);
    if (selected) return { target: { kind: "agent", id: selected.id, name: selected.name }, body: text };
  }
  if (speakerId) {
    const speaker = agents.find((agent) => agent.id === speakerId);
    if (speaker) return { target: { kind: "agent", id: speaker.id, name: speaker.name }, body: text };
  }
  return { target: { kind: "grok", id: "grok-bot", name: "Grok Bot" }, body: text };
}
