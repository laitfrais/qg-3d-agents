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
  extra: Partial<InboxItem> = {},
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
    contextSummary: null,
    replyDraft: null,
    replyRevision: 0,
    replyStatus: "none",
    replyError: null,
    replyRequestedAt: null,
    replySentAt: null,
    needsReply: true,
    triageReason: null,
    triageOverride: null,
    ...extra,
  };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export const SEED_INBOX: InboxItem[] = [
  demo(1, "slack", "Camille Exemple", "Peux-tu relire la proposition avant envoi ?", 120, false, undefined, {
    contextSummary: "Camille a préparé une proposition pour un partenaire fictif et attend ta relecture avant vendredi.",
    replyDraft: "Salut Camille, je la relis cet après-midi et je te fais un retour avant ce soir.",
    replyRevision: 1,
    replyStatus: "ready",
  }),
  demo(2, "discord", "Alex Démo", "Question sur la date du prochain événement", 35),
  demo(3, "slack", "Sacha Test", "Besoin de ton avis sur la maquette", 27 * 60, false, undefined, {
    contextSummary: "Deux variantes de l'écran d'accueil sont proposées, Sacha attend ton choix.",
    replyStatus: "generating",
    replyRequestedAt: ago(2),
  }),
  demo(4, "discord", "Noa Fictif", "Retour attendu sur le planning de la semaine", 3 * 24 * 60 + 40, false, undefined, {
    replyDraft: "Le planning me va, on garde la réunion de mardi.",
    replyRevision: 2,
    replyStatus: "validated",
  }),
  demo(5, "whatsapp", "Lou Essai", "On cale un créneau cette semaine ?", 6 * 60, false, "https://web.whatsapp.com/", {
    replyDraft: "Avec plaisir, jeudi à 14 h ça te va ?",
    replyRevision: 1,
    replyStatus: "failed",
    replyError: "Envoi impossible : la conversation n'a pas été retrouvée (exemple).",
  }),
  demo(6, "mail", "Robin Modèle", "Devis à confirmer pour le mois prochain", 4 * 60, false, "https://mail.google.com/mail/u/0/#inbox/demo-6"),
  demo(7, "mail", "Charlie Fictif", "Disponible pour un appel jeudi ?", 26 * 60, false, "https://mail.google.com/mail/u/0/#inbox/demo-7"),
  demo(8, "slack", "Eden Exemple", "Tu confirmes la salle pour lundi ?", 5 * 60, false, undefined, {
    status: "answered",
    replyDraft: "Oui, la salle du fond est réservée pour lundi matin.",
    replyRevision: 1,
    replyStatus: "sent",
    replySentAt: ago(20),
  }),
  demo(9, "discord", "Max Démo", "Top, merci beaucoup", 50, false, undefined, {
    needsReply: false,
    triageReason: "Simple remerciement, rien n'est attendu.",
  }),
  demo(10, "slack", "Jo Essai", "Je suis dispo pour la démo", 3 * 60, false, undefined, {
    needsReply: false,
    triageOverride: "dismissed",
  }),
  demo(11, "sms", "Sam Factice", "Tu peux me rappeler en fin de journée ?", 90, false, "https://messages.google.com/web/"),
];
