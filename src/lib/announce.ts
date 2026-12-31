/** Spoken-only wording of automatic announcements. Stored and displayed texts never change. */

import { validationHoldsQueue } from "./awaiting";
import type { AgentStateRecord, ValidationItem } from "./types";

// Nouns we know the gender of: enough to say « sur le / la / l' / les ».
const MASCULINE = words(
  "accord accueil achat acompte agenda atelier anniversaire article audit avenant avis bail bilan billet bon brief budget bug calendrier " +
    "chiffrage choix colis compte contenu contrat courrier créneau dépôt devis dîner dispositif document dossier emploi " +
    "entretien envoi événement examen export fichier formulaire jalon justificatif lancement lien logement loyer lot mail " +
    "message modèle mois montant nouveau paiement partenariat patch planning plan point portail post prêt prix problème " +
    "profil programme projet questionnaire rapport recrutement remboursement rendez-vous report retour salaire serveur site " +
    "sondage stage stock sujet suivi support tableau tarif test texte ticket total tournoi train transfert transport " +
    "trimestre virement visuel voyage week-end",
);
const FEMININE = words(
  "adresse affiche alerte annonce assurance attestation autorisation banque campagne candidature charte commande communication " +
    "compta comptabilité confirmation convention correction cotisation date décision déclaration demande dépense échéance " +
    "embauche enquête facture feuille fiche formation formule grille hausse idée image inscription invitation liste livraison " +
    "maintenance maquette mise modification note offre organisation page période proposition publication question " +
    "rectification récap refonte règle relance réponse réservation réunion saison semaine séance signature situation soirée " +
    "sortie stratégie subvention synthèse taxe todo trésorerie validation vente version vidéo visite",
);
/** Words placed before the noun: the gender comes from the noun that follows. */
const ADJECTIVES = words(
  "prochain prochaine nouveau nouvel nouvelle premier première dernier dernière second seconde deuxième petit petite gros grosse ancien ancienne futur future",
);

function words(list: string): Set<string> {
  return new Set(list.split(" "));
}

const DONE =
  "prête?s?|proposée?s?|envoyée?s?|livrée?s?|rédigée?s?|préparée?s?|terminée?s?|disponibles?|rattachée?s?|corrigée?s?|transmise?s?|créée?s?|mise?s? à jour|en attente|en cours";
const TO_DO = "relire|valider|signer|vérifier|confirmer|envoyer|arbitrer|choisir|trancher|approuver|payer|dater";
/** Where the subject stops and what happened to it starts. */
const TAIL = new RegExp(
  `\\s+(?:(?:est|sont|a été|ont été)\\s+)?(?:(?:${DONE})(?![\\p{L}\\p{N}])|(?:à|avant de)\\s+(?:${TO_DO})(?![\\p{L}])).*$`,
  "iu",
);
/** Words wrapped around the subject: « J'attends ta réponse sur … », « Peux-tu valider … ». */
const LEAD = [
  /^(?:bonjour|salut|léo|hello)\s*[,!:]\s*/iu,
  /^(?:j['’]attends|attends?|en attente de|j['’]ai besoin de|besoin de)\s+(?:ta|ton|votre|une?)\s+(?:validation|réponse|retour|avis|accord|décision|feu vert)\s+(?:sur|pour|concernant|au sujet de)\s+/iu,
  /^(?:j['’]attends|attends?|en attente de|j['’]ai besoin de|besoin de)\s+(?:ta|ton|votre|une?)\s+(?:validation|réponse|retour|avis|accord|décision|feu vert)\s+(?=(?:du|de la|de l['’]|des|d['’]une?)\s)/iu,
  /^(?:j['’]ai\s+)?(?:une?\s+)?(?:question|validation|décision|avis|accord)\s*(?:sur|concernant|à propos de|pour|:)\s+/iu,
  /^(?:validation|brouillon)\s+(?=(?:du|de la|de l['’]|des|de|d['’])[\s\p{L}])/iu,
  /^(?:(?:peux|pourrais|veux)[- ]tu|tu (?:peux|pourrais|veux bien)|merci de)\s+(?:me\s+)?/iu,
  new RegExp(`^(?:${TO_DO}|tu (?:valides|confirmes|signes|choisis))\\s+(?=(?:le|la|les|l['’]|une?|ce|cette|ces|mon|ma|mes)[\\s'’\\p{L}])`, "iu"),
];

/** Without parentheses, links or Markdown marks: none of them reads well aloud. */
function plain(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\([^()]*\)/g, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ (?=[.,])/g, "")
    .trim();
}

function sentences(text: string): string[] {
  return plain(text)
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}«])|\n+/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

function gender(noun: string): { plural: boolean; female: boolean } | null {
  const word = noun.toLowerCase();
  for (const [form, plural] of [
    [word, false],
    [word.replace(/[sx]$/, ""), true],
  ] as const) {
    if (MASCULINE.has(form)) return { plural, female: false };
    if (FEMININE.has(form)) return { plural, female: true };
  }
  return null;
}

/** « formulaire » → « le formulaire ». Null when the noun is unknown. */
function withArticle(phrase: string): string | null {
  const parts = phrase.split(" ");
  const noun = parts.find((part) => !ADJECTIVES.has(part.toLowerCase())) ?? "";
  const found = gender(noun);
  if (!found) return null;
  // An acronym or a proper name keeps its capitals.
  const rest = /^\p{Lu}\p{Ll}/u.test(phrase) ? phrase[0].toLowerCase() + phrase.slice(1) : phrase;
  if (found.plural) return `les ${rest}`;
  if (/^(?:[aeiouàâéèêëîïôûù]|h(?!ausse))/iu.test(rest)) return `l'${rest}`;
  return `${found.female ? "la" : "le"} ${rest}`;
}

/** The subject with its determiner, or null if the text does not start with one we can read. */
function nounPhrase(text: string): string | null {
  // « du formulaire » → « le formulaire ».
  const value = text
    .replace(/^(?:(?:de la|du|des|de)\s+|de l['’]|d['’](?=une?\s)|d['’])/iu, (lead) => {
      const low = lead.toLowerCase().trim();
      if (low === "du") return "le ";
      if (low === "des") return "les ";
      if (low === "de la") return "la ";
      if (low.startsWith("de l")) return "l'";
      return "";
    })
    .trim();
  const article = /^(le |la |les |l['’]|une? |des )/iu.exec(value)?.[0];
  if (article) {
    const rest = value.slice(article.length);
    // « un modèle » is « le modèle » once it is the subject of a question.
    if (/^une? $/iu.test(article)) return withArticle(rest);
    return `${article.toLowerCase().replace("des ", "les ")}${rest}`;
  }
  if (/^(?:ce|cet|cette|ces|ton|ta|tes|mon|ma|mes|notre|nos) /iu.test(value)) return value[0].toLowerCase() + value.slice(1);
  return withArticle(value);
}

/** A few words: cut at the first natural break, never in the middle of one. */
function tidy(phrase: string): string {
  let value = phrase
    .replace(TAIL, "")
    .split(/\s*(?:[,;:?!…]|\.(?=\s|$)|\s[-–—]\s|\s(?:qui|que|dont|afin|parce|avant de|dans (?:notre|la) conversation)(?=\s)|\sque?['’])/iu)[0]
    .trim();
  // « projet de note sur le loyer » : the subject is what follows « sur ».
  const about = /^(?:le |la |l['’])?(?:projet|proposition|point|décision|note)\b.*?\ssur\s+((?:le |la |les |l['’]).+)$/iu.exec(value);
  if (about) value = about[1];
  // « le devis et facture » → « le devis et la facture ».
  value = value.replace(/^((?:le|la) \S+(?: \S+)?) et (\p{Ll}+)/u, (all, first: string, noun: string) => {
    const second = gender(noun) ? withArticle(noun) : null;
    return second ? `${first} et ${second}` : all;
  });
  // « le brief du matin et aligne les priorités » : a second action is not part of the subject.
  value = value.replace(/\set\s+(?!(?:le|la|les|un|une|de|du|des)\s|l['’]|d['’])(\p{L}+).*$/u, (rest, next: string) =>
    gender(next) || ADJECTIVES.has(next.toLowerCase()) || /^\p{Lu}/u.test(next) ? rest : "",
  );
  for (const cut of [/\s(?:pour|avec|via|suite à)\s/iu, /\set\s/iu]) {
    if (value.split(" ").length <= 9) break;
    value = value.split(cut)[0];
  }
  return value
    .split(" ")
    .slice(0, 10)
    .join(" ")
    .replace(/(?:\s+(?:de|du|des|d['’]|à|au|aux|le|la|les|l['’]|un|une|et|ou|pour|sur|avec|en|par))+$/iu, "")
    .trim();
}

function unwrap(sentence: string): string {
  let value = sentence.trim();
  for (const lead of LEAD) value = value.replace(lead, "");
  return value;
}

/** Best first: a known noun phrase, then one found further in, then a short label. */
function topic(texts: string[]): { phrase: string; article: boolean } | null {
  const all = texts.flatMap(sentences);
  for (const sentence of all.slice(0, 1)) {
    // « Atelier Zorglub : … »: what stands before the colon names the subject.
    const label = /^([^:.?!]{3,50}?)\s*:\s/u.exec(sentence)?.[1];
    if (label && label.split(" ").length <= 5) {
      const named = nounPhrase(tidy(unwrap(label)));
      if (named) return { phrase: named, article: true };
    }
  }
  for (const sentence of all) {
    const found = nounPhrase(unwrap(sentence));
    const phrase = found ? tidy(found) : "";
    if (phrase && !/^(?:le|la|les|l['’])$/iu.test(phrase)) return { phrase, article: true };
  }
  // « Est-ce que je peux envoyer la relance ? » : the first noun phrase we know.
  for (const sentence of all) {
    for (const match of sentence.matchAll(/(?<![\p{L}])(?:le |la |les |l['’]|une? )/giu)) {
      const found = nounPhrase(sentence.slice(match.index));
      const head = found?.replace(/^(?:le |la |les |l['’])/u, "").split(" ");
      const noun = head?.find((part) => !ADJECTIVES.has(part.toLowerCase())) ?? "";
      if (found && gender(noun.replace(/[^\p{L}-].*$/u, ""))) return { phrase: tidy(found), article: true };
    }
  }
  // A short label with a noun we do not know: said as is, without guessing its gender.
  const label = tidy(unwrap(all[0] ?? ""));
  const isLabel =
    label.split(" ").length <= 5 &&
    /^\p{Lu}/u.test(label) &&
    !/^(?:je|j['’]|tu|on|nous|il|elle|est-ce|qu|c['’]est|attends?|besoin|ok|oui|non|merci|prête?|disponible|quel|quelle|comment|pourquoi|quand|où)(?![\p{L}])/iu.test(label) &&
    !/(?<![\p{L}])(?:je|tu|j['’])/iu.test(label);
  return label && isLabel ? { phrase: label, article: false } : null;
}

export function questionAnnouncement(...texts: string[]): string {
  const found = topic(texts);
  if (!found) return "Question pour toi.";
  return found.article ? `Question sur ${found.phrase}.` : `Question : ${found.phrase}.`;
}

/** Short subject for the one arrival sentence. Empty when nothing readable remains. */
export function shortSubject(...texts: string[]): string {
  const found = topic(texts);
  if (found?.phrase) return found.phrase;
  const value = plain(texts.find((text) => text.trim()) ?? "")
    .replace(/[.…]+$/, "")
    .trim();
  if (!value) return "";
  if (value.length <= 80) return value;
  const cut = value.slice(0, 80);
  const at = cut.lastIndexOf(" ");
  return (at > 40 ? cut.slice(0, at) : cut).trim();
}

/** The only spoken line: a new arrival at Léo's desk. */
export function arrivalAnnouncement(name: string, kind: "question" | "validation", subject: string): string {
  const who = name.trim();
  const about = subject.trim();
  if (!who || !about) return "";
  return kind === "validation" ? `${who} a besoin de ta validation pour ${about}.` : `${who} a une question sur ${about}.`;
}

/** A status report: its first sentence, without the details. */
export function briefStatus(text: string): string {
  let first = sentences(text)[0] ?? "";
  if (first.split(" ").length > 16) first = first.split(/[,;]\s/)[0];
  first = first.replace(/[\s:;,.]+$/u, "");
  return /[!?…]$/.test(first) || !first ? first : `${first}.`;
}

export type Announcement = {
  /** `state:<agent>` or `validation:<id>`. */
  key: string;
  agentId: string;
  spoken: string;
  full: string;
  /** The messages this announcement covers: none of them is announced again. */
  ids: string[];
};

/** The same instant however it is written: « …T…Z », « … …+00 », « …+00:00 ». */
function instant(value: string): string {
  const time = Date.parse(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(time) ? value : String(time);
}

/** Identity of one status report, the same from realtime and from a reload. */
export function stateMessageId(state: AgentStateRecord): string {
  return `state|${instant(state.observedAt)}|${state.question ?? ""}|${state.summary}`;
}

/** Key under which the store remembers it has seen this report. */
export function stateMark(state: AgentStateRecord): string {
  return `${state.agentId.toLowerCase()}|${stateMessageId(state)}`;
}

export function validationMessageId(item: Pick<ValidationItem, "id">): string {
  return `validation:${item.id}`;
}

export function isAsking(state: Pick<AgentStateRecord, "needsInput" | "question" | "status">): boolean {
  return state.needsInput || state.status === "needs_input" || Boolean(state.question);
}

export function stateAnnouncement(state: AgentStateRecord): Announcement {
  const full = (state.question || state.summary || "").trim();
  const spoken = !full ? "" : isAsking(state) ? questionAnnouncement(full, state.summary) : briefStatus(full);
  return { key: `state:${state.agentId}`, agentId: state.agentId, spoken, full, ids: [stateMessageId(state)] };
}

export function validationText(item: Pick<ValidationItem, "title" | "summary">): string {
  const title = item.title.trim().replace(/[.\s]+$/, "");
  return [title && `${title}.`, item.summary.trim()].filter(Boolean).join(" ");
}

export function validationAnnouncement(item: ValidationItem): Announcement {
  return {
    key: `validation:${item.id}`,
    agentId: item.agentId,
    spoken: questionAnnouncement(item.title, item.summary),
    full: validationText(item),
    ids: [validationMessageId(item)],
  };
}

/** Whether hearing the full text would add something. */
export function isShortened({ spoken, full }: Announcement): boolean {
  const bare = (text: string) => text.normalize("NFC").replace(/[\s.]+/g, "");
  return bare(spoken) !== bare(full);
}

export function arrivalMark(agentId: string): string {
  return `arrival:${agentId}`;
}

/**
 * Speak only when an agent newly starts waiting for Léo.
 * Agents already waiting, status changes, replies and reloads stay silent.
 * A later stay, after the agent has left, is a new arrival.
 */
export function planArrivals(
  agents: Array<{ id: string; name: string }>,
  states: Record<string, AgentStateRecord>,
  validations: ValidationItem[],
  queueClearedAt: Record<string, string>,
  spokenKeys: Record<string, string>,
  awaitingOf: (agentId: string) => boolean,
): { marks: [string, string][]; say: Announcement[] } {
  const marks: [string, string][] = [];
  const say: Announcement[] = [];
  for (const agent of agents) {
    const key = arrivalMark(agent.id);
    const awaiting = awaitingOf(agent.id);
    if (!awaiting) {
      if (spokenKeys[key]) marks.push([key, ""]);
      continue;
    }
    if (spokenKeys[key]) continue;
    const files = validations.filter((item) => item.agentId === agent.id && validationHoldsQueue(item, queueClearedAt[agent.id]));
    const state = states[agent.id];
    const kind = files.length > 0 ? "validation" : "question";
    const subject = kind === "validation" ? shortSubject(files[0].title, files[0].summary) : shortSubject(state?.question ?? "", state?.summary ?? "");
    const spoken = arrivalAnnouncement(agent.name, kind, subject);
    marks.push([key, "seen"]);
    if (!spoken) continue;
    say.push({ key, agentId: agent.id, spoken, full: spoken, ids: [key] });
  }
  return { marks, say };
}
