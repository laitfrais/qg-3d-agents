/** Mode démo : joue le rôle d'Hector dans l'onglet, sans rien envoyer nulle part. */
import type { InboxItem, ReplyRequest } from "./inbox";

const DELAY_MS = 2500;

export function simulateInboxAgent(request: ReplyRequest, update: (change: (item: InboxItem) => InboxItem) => void) {
  setTimeout(() => {
    update((item) => {
      if (request.action === "approve") {
        if (item.replyStatus !== "validated") return item;
        return { ...item, replyStatus: "sent", replySentAt: new Date().toISOString(), status: "answered", snoozeUntil: null };
      }
      if (item.replyStatus !== "generating" && item.replyStatus !== "revising") return item;
      const first = item.personName.split(" ")[0];
      const draft =
        request.action === "generate"
          ? `Salut ${first}, merci pour ton message. Je regarde et je te réponds précisément dans la journée.`
          : `${item.replyDraft ?? `Salut ${first},`}\n\n(Démo, révisé selon ta consigne : ${request.instruction?.trim()})`.slice(0, 4000);
      return { ...item, replyStatus: "ready", replyDraft: draft, replyRevision: item.replyRevision + 1 };
    });
  }, DELAY_MS);
}
