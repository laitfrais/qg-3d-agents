/** Conversation d'exemple affichée sans Supabase. Fichiers générés par scripts/make-demo-assets.py. */

import type { ThreadAttachment, ThreadMessage } from "./chat";

function file(id: string, name: string, mime: string, size: number, durationMs: number | null = null): ThreadAttachment {
  return { id, name, mime, size, durationMs, transcript: null, url: `/demo/${name}` };
}

const started = Date.now();
const ago = (minutes: number) => new Date(started - minutes * 60_000).toISOString();

export function demoThread(agentId: string): ThreadMessage[] {
  const message = (
    index: number,
    from: "leo" | "agent",
    minutes: number,
    body: string,
    attachments: ThreadAttachment[] = [],
  ): ThreadMessage => ({
    id: `demo-${agentId}-${index}`,
    from,
    body,
    createdAt: ago(minutes),
    deliveredAt: from === "leo" ? ago(minutes - 1) : null,
    attachments,
  });
  return [
    message(1, "leo", 1500, "Tu peux me préparer le brief de la semaine ?"),
    message(2, "agent", 1490, "C'est prêt, le voici. **Trois points** à voir ensemble.", [
      file("demo-brief", "brief.pdf", "application/pdf", 605),
    ]),
    message(3, "leo", 42, "", [file("demo-note", "note.wav", "audio/wav", 48044, 3000)]),
    message(4, "agent", 38, "Bien reçu. Voici la maquette du tableau de bord :", [
      file("demo-maquette", "maquette.png", "image/png", 4326),
    ]),
  ];
}
