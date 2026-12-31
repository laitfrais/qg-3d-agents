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
    replyValidatedAt: null,
    replySentAt: null,
    needsReply: true,
    triageReason: null,
    triageOverride: null,
    history: [],
    ...extra,
  };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** Fil fictif : [minutes écoulées, message de Léo ?, texte]. */
const thread = (author: string, messages: [number, boolean, string][]) =>
  messages.map(([minutes, fromLeo, text]) => ({ author: fromLeo ? "Léo" : author, fromLeo, text, sentAt: ago(minutes) }));

export const SEED_INBOX: InboxItem[] = [
  demo(1, "slack", "Camille Exemple", "Peux-tu relire la proposition avant envoi ?", 120, false, undefined, {
    contextSummary: "Camille a préparé une proposition pour un partenaire fictif et attend ta relecture avant vendredi.",
    replyDraft: "Salut Camille, je la relis cet après-midi et je te fais un retour avant ce soir.",
    replyRevision: 1,
    replyStatus: "ready",
    history: thread("Camille Exemple", [
      [3 * 24 * 60, false, "Salut, je démarre la proposition pour le partenaire (exemple)."],
      [3 * 24 * 60 - 12, true, "Top. Tu me l'envoies quand elle est prête ?"],
      [26 * 60, false, "Première version terminée. Il reste le budget à caler."],
      [25 * 60, true, "Garde une marge sur le budget, et raccourcis l'intro."],
      [180, false, "C'est fait : intro plus courte et budget ajusté.\nJe dois l'envoyer avant vendredi."],
      [120, false, "Peux-tu relire la proposition avant envoi ?"],
    ]),
  }),
  demo(2, "discord", "Alex Démo", "Question sur la date du prochain événement", 35, false, undefined, {
    history: thread("Alex Démo", [
      [50, false, "On hésite entre le 14 et le 21 pour l'événement."],
      [42, true, "Le 14 je ne suis pas là."],
      [35, false, "Alors le 21, ça te va ?"],
    ]),
  }),
  demo(3, "slack", "Sacha Test", "Besoin de ton avis sur la maquette", 27 * 60, false, undefined, {
    contextSummary: "Deux variantes de l'écran d'accueil sont proposées, Sacha attend ton choix.",
    replyStatus: "generating",
    replyRequestedAt: ago(2),
  }),
  demo(4, "discord", "Noa Fictif", "Retour attendu sur le planning de la semaine", 3 * 24 * 60 + 40, false, undefined, {
    replyDraft: "Le planning me va, on garde la réunion de mardi.",
    replyRevision: 2,
    replyStatus: "validated",
    replyValidatedAt: ago(30),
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
  demo(11, "sms", "Sam Factice", "Tu peux me rappeler en fin de journée ?", 90, false, "https://messages.google.com/web/", {
    history: thread("Sam Factice", [
      [100, false, "Tu es dispo aujourd'hui ?"],
      [95, true, "En réunion jusqu'à 16 h."],
      [90, false, "Tu peux me rappeler en fin de journée ?"],
    ]),
  }),
];
