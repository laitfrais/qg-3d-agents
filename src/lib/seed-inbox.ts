import type { InboxItem, InboxSource } from "./inbox";

/** Fictitious examples, only used in demo mode. */
function demo(
  n: number,
  source: InboxSource,
  personName: string,
  subject: string,
  minutesAgo: number,
  pinned = false,
  permalink = `https://example.com/message-${n}`,
): InboxItem {
  return {
    id: `demo-inbox-${n}`,
    source,
    externalKey: `demo:${n}`,
    personName,
    avatarUrl: null,
    subject,
    permalink,
    receivedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    status: "pending",
    snoozeUntil: null,
    pinned,
  };
}

export const SEED_INBOX: InboxItem[] = [
  demo(1, "slack", "Camille Exemple", "Peux-tu relire la proposition avant envoi ?", 120),
  demo(2, "discord", "Alex Démo", "Question sur la date du prochain événement", 35),
  demo(3, "slack", "Sacha Test", "Besoin de ton avis sur la maquette", 27 * 60),
  demo(4, "discord", "Noa Fictif", "Retour attendu sur le planning de la semaine", 3 * 24 * 60 + 40),
  demo(5, "whatsapp", "Lou Essai", "On cale un créneau cette semaine ?", 6 * 60),
  demo(6, "mail", "Robin Modèle", "Devis à confirmer pour le mois prochain", 4 * 60, false, "https://mail.google.com/mail/u/0/#inbox/demo-6"),
  demo(7, "mail", "Charlie Fictif", "Disponible pour un appel jeudi ?", 26 * 60, false, "https://mail.google.com/mail/u/0/#inbox/demo-7"),
];
