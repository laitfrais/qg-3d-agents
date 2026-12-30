import { briefStatus, isShortened, planAnnouncements, questionAnnouncement, stateAnnouncement, stateMessageId, validationAnnouncement, type Asked } from "../src/lib/announce";
import { GROK_BOT_ID } from "../src/lib/ids";
import { SEED_WORLD } from "../src/lib/seed-world";
import { announce, markAnnounced, speakFrench, stopSpeech } from "../src/lib/speech";
import { withSpokenIntro } from "../src/lib/speech-intro";
import { useQgStore } from "../src/lib/store";

const failures: string[] = [];
let checks = 0;
function equal(name: string, actual: unknown, expected: unknown) {
  checks += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: ${JSON.stringify(actual)} au lieu de ${JSON.stringify(expected)}`);
  }
}

// Fausses API du navigateur : rien ne sort de la machine.
const uttered: string[] = [];
const requested: string[] = [];
let played = 0;
let server: "off" | "ok" | "error" | "blocked" | "cut" = "off";

class Utterance {
  onend: (() => void) | null = null;
  constructor(public text: string) {}
}
class FakeAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  currentTime = 0;
  pause() {}
  play() {
    if (server === "blocked") return Promise.reject(new Error("autoplay"));
    played += 1;
    this.currentTime = 1;
    setTimeout(() => (server === "cut" ? this.onerror?.() : this.onended?.()), 0);
    return Promise.resolve();
  }
}
Object.assign(globalThis, {
  SpeechSynthesisUtterance: Utterance,
  Audio: FakeAudio,
  window: {
    setTimeout,
    clearTimeout,
    speechSynthesis: {
      getVoices: () => [{ name: "Test", lang: "fr-FR" }],
      addEventListener: () => undefined,
      cancel: () => undefined,
      speak: (utter: Utterance) => {
        uttered.push(utter.text);
        setTimeout(() => utter.onend?.(), 0);
      },
    },
  },
  fetch: async (_url: string, init: { body: string }) => {
    requested.push((JSON.parse(init.body) as { text: string }).text);
    if (server === "off") return new Response(null, { status: 204 });
    if (server === "error") return new Response(null, { status: 500 });
    return new Response(new Uint8Array(64));
  },
});

async function say(text: string, agentId: string) {
  uttered.length = 0;
  requested.length = 0;
  played = 0;
  speakFrench(text, agentId);
  await new Promise((resolve) => setTimeout(resolve, 30));
}

const INTROS: Record<string, string> = {
  Bertrand: "Bertrand, Chef de cabinet.",
  Hector: "Hector, Assistant.",
  Sylvie: "Sylvie, Comptabilité.",
  Guèze: "Guèze, Pédagogie.",
  Caroline: "Caroline, Juridique.",
  Adèle: "Adèle, Développement.",
  Olivia: "Olivia, Data.",
  Rémi: "Rémi, Prestataires.",
  Julien: "Julien, Chef de projet NationsGlory Bedrock.",
  Mathilde: "Mathilde, Cheffe de projet Paladium Bedrock.",
  Thomas: "Thomas, Chef de projet Paladium Java.",
  Margot: "Margot, Finance.",
  Camille: "Camille, Social.",
  Antoine: "Antoine, Administratif.",
  Hugo: "Hugo, Bien-être.",
};

async function main() {
  // Voix serveur : même texte, une seule fois.
  const olivia = SEED_WORLD.agents.find((agent) => agent.name === "Olivia")!;
  server = "error";
  await say("Voici.", olivia.id);
  equal("repli sur erreur : texte envoyé", requested, ["Olivia, Data. Voici."]);
  equal("repli sur erreur : entendu une fois", [played, uttered], [0, ["Olivia, Data.", "Voici."]]);

  server = "blocked";
  await say("Olivia, Data. Voici.", olivia.id);
  equal("repli si lecture refusée : texte envoyé", requested, ["Olivia, Data. Voici."]);
  equal("repli si lecture refusée : entendu une fois", [played, uttered], [0, ["Olivia, Data.", "Voici."]]);

  server = "ok";
  await say("Voici.", olivia.id);
  equal("voix serveur : texte envoyé", requested, ["Olivia, Data. Voici."]);
  equal("voix serveur : pas de seconde lecture", [played, uttered], [1, []]);

  server = "cut";
  await say("Voici.", olivia.id);
  equal("coupure en cours : pas de répétition", [played, uttered], [1, []]);

  // Sans clé serveur (204), le navigateur parle ; le client le retient ensuite.
  server = "off";
  await say("Voici.", olivia.id);
  equal("sans clé : entendu une fois", [requested, uttered], [["Olivia, Data. Voici."], ["Olivia, Data.", "Voici."]]);

  equal("tous les agents sont couverts", SEED_WORLD.agents.map((agent) => agent.name), Object.keys(INTROS));
  for (const agent of SEED_WORLD.agents) {
    await say("Bonjour.", agent.id);
    equal(`intro de ${agent.name}`, uttered, [INTROS[agent.name], "Bonjour."]);
  }
  await say("Bien reçu.", "grok-bot");
  equal("Grok Bot", uttered, ["Grok Bot.", "Bien reçu."]);
  await say("Bien reçu.", GROK_BOT_ID);
  equal("Grok Bot par identifiant", uttered, ["Grok Bot.", "Bien reçu."]);

  const margot = SEED_WORLD.agents.find((agent) => agent.name === "Margot")!;
  const thomas = SEED_WORLD.agents.find((agent) => agent.name === "Thomas")!;

  for (const written of [
    "Olivia, Data. Voici.",
    "olivia, data : Voici.",
    "Olivia · Data — Voici.",
    "Olivia (Data) : Voici.",
    "**Olivia, Data.** Voici.",
    "Olivia, Data. Olivia, Data. Voici.",
  ]) {
    equal(`pas de doublon pour ${written}`, withSpokenIntro(written, olivia, true), "Olivia, Data. Voici.");
  }
  equal("intro abrégée remplacée", withSpokenIntro("Margot, VP Finance. Voici.", margot, true), "Margot, Finance. Voici.");
  equal("intro abrégée CP", withSpokenIntro("Thomas · CP PalaJava : voici.", thomas), "Thomas, Chef de projet Paladium Java. voici.");
  equal("intro seule", withSpokenIntro("Olivia, Data", olivia, true), "Olivia, Data.");
  equal("phrase qui ressemble à une intro", withSpokenIntro("Olivia, data manquante.", olivia, true), "Olivia, Data. Olivia, data manquante.");
  equal("nom sans rôle conservé", withSpokenIntro("Olivia a fini.", olivia, true), "Olivia, Data. Olivia a fini.");
  equal("Grok Bot sujet de phrase", withSpokenIntro("Grok Bot a fini.", { name: "Grok Bot", shortRole: "", roleLabel: "" }), "Grok Bot. Grok Bot a fini.");
  equal("sans rôle court", withSpokenIntro("Voici.", { name: "Nova", shortRole: "", roleLabel: "Veille : liens" }), "Nova, Veille. Voici.");

  // Questions : seul le sujet est dit. Données inventées.
  for (const [text, expected] of [
    ["Brouillon du questionnaire des bénévoles prêt à relire.", "Question sur le questionnaire des bénévoles."],
    ["Idée pour la fête de juin prête. J'attends ton choix.", "Question sur l'idée pour la fête de juin."],
    ["Atelier Zorglub : devis reçus (deux offres). Détail dans le fil.", "Question sur l'atelier Zorglub."],
    ["Compta Zorglub : factures classées.", "Question sur la compta Zorglub."],
    ["Attend ta validation sur un modèle de contrat.", "Question sur le modèle de contrat."],
    ["Tu veux que j'envoie la relance au traiteur ?", "Question sur la relance au traiteur."],
    ["Peux-tu valider le budget du tournoi ?", "Question sur le budget du tournoi."],
    ["Prépare le point du mois et vérifie les courses.", "Question sur le point du mois."],
    ["Range le planning du local et prévient le traiteur.", "Question sur le planning du local."],
    ["Affiche du tournoi (v3)", "Question sur l'affiche du tournoi."],
    ["Inscriptions au tournoi", "Question sur les inscriptions au tournoi."],
    ["Signer le bail du local", "Question sur le bail du local."],
    ["Demande de stage à valider", "Question sur la demande de stage."],
    ["Projet de note sur le loyer", "Question sur le loyer."],
    ["Courrier et attestation 2030", "Question sur le courrier et l'attestation 2030."],
    ["Zorglub", "Question : Zorglub."],
    ["Quelle date tu préfères ?", "Question pour toi."],
    ["J'attends ta réponse.", "Question pour toi."],
    ["", "Question pour toi."],
  ]) {
    equal(`sujet de « ${text} »`, questionAnnouncement(text), expected);
  }
  equal("sujet pris dans le résumé", questionAnnouncement("On y va ?", "Réservation de la salle"), "Question sur la réservation de la salle.");
  equal("statut bref", briefStatus("Affiches livrées (deux formats). Prête pour la suite."), "Affiches livrées.");
  equal("statut déjà court", briefStatus("Disponible"), "Disponible.");

  const waiting = {
    ...SEED_WORLD.states.find((state) => state.agentId === olivia.id)!,
    status: "needs_input" as const,
    needsInput: true,
    question: "Brouillon du questionnaire prêt à relire.",
    summary: "Brouillon du questionnaire prêt à relire.",
  };
  const asked = stateAnnouncement(waiting);
  equal("annonce d'une question", [asked.spoken, asked.full, isShortened(asked)], ["Question sur le questionnaire.", waiting.question, true]);
  await say(asked.spoken, olivia.id);
  equal("question avec intro", uttered, ["Olivia, Data.", "Question sur le questionnaire."]);
  await say(asked.full, olivia.id);
  equal("réécoute complète", uttered, ["Olivia, Data.", "Brouillon du questionnaire prêt à relire."]);

  const file = {
    id: "v1", agentId: olivia.id, title: "Sondage des bénévoles", summary: "Dix questions à relire.", link: null,
    kind: "document" as const, status: "pending" as const, leoComment: "", createdAt: "", decidedAt: null,
  };
  equal("dossier : texte complet", validationAnnouncement(file).full, "Sondage des bénévoles. Dix questions à relire.");

  const spokenKeys: Record<string, string> = {};
  const recent: Asked = new Map();
  const plan = (states: (typeof waiting)[], files: (typeof file)[], now: number) => {
    const result = planAnnouncements(Object.fromEntries(states.map((state) => [state.agentId, state])), files, spokenKeys, recent, now);
    Object.assign(spokenKeys, Object.fromEntries(result.marks));
    return [result.say.map((item) => item.spoken), result.shortened.map((item) => item.key)];
  };
  equal("question et dossier ensemble : une annonce, deux textes", plan([waiting], [file], 0), [["Question sur le questionnaire."], [`state:${olivia.id}`, "validation:v1"]]);
  equal("rien de neuf", plan([waiting], [file], 1_000), [[], []]);
  equal("dossier juste après la question : muet", plan([waiting], [file, { ...file, id: "v2" }], 2_000)[0], []);
  equal(
    "dossiers plus tard : un par sujet",
    plan([waiting], [{ ...file, id: "v3" }, { ...file, id: "v4" }, { ...file, id: "v5", title: "Bail du local" }], 100_000)[0],
    ["Question sur le sondage des bénévoles.", "Question sur le bail du local."],
  );
  equal("question juste après son dossier : muette", plan([{ ...waiting, observedAt: "plus tard" }], [], 101_000)[0], []);
  equal("dossier déjà décidé : muet", plan([], [{ ...file, id: "v6", status: "approved" as never }], 500_000)[0], []);

  // File d'attente : les annonces se suivent, sans répétition ; une réponse directe coupe.
  server = "off";
  const listen = async (run: () => void) => {
    stopSpeech();
    uttered.length = 0;
    run();
    await new Promise((resolve) => setTimeout(resolve, 60));
    return uttered;
  };
  equal(
    "deux annonces à la suite",
    await listen(() => {
      announce("Question sur le bail.", olivia.id, ["a1"]);
      announce("Question sur le bail.", olivia.id, ["a1"]);
      announce("Question sur le loyer.", "grok-bot", ["a2"]);
    }),
    ["Olivia, Data.", "Question sur le bail.", "Grok Bot.", "Question sur le loyer."],
  );
  equal(
    "annonce retirée seule",
    await listen(() => {
      const cancel = announce("Question sur le bail.", olivia.id, ["b1"]);
      announce("Question sur le loyer.", olivia.id, ["b2"]);
      cancel();
    }),
    ["Olivia, Data.", "Question sur le loyer."],
  );
  equal(
    "réponse directe entière, annonce après",
    await listen(() => {
      announce("Question sur le bail.", olivia.id, ["c1"]);
      speakFrench("Voici tout. Et la suite.", "grok-bot");
      announce("Question sur le loyer.", olivia.id, ["c2"]);
    }),
    ["Grok Bot.", "Voici tout.", "Et la suite.", "Olivia, Data.", "Question sur le loyer."],
  );

  // Régression : un même statut, vu par le temps réel puis par les rechargements,
  // n'est annoncé qu'une fois. Données inventées.
  const caroline = SEED_WORLD.agents.find((agent) => agent.name === "Caroline")!;
  const report = (observedAt: string, summary = "Mise à jour du dossier Zorglub.", agentId = caroline.id) => ({
    ...SEED_WORLD.states.find((state) => state.agentId === agentId)!,
    status: "working" as const,
    needsInput: false,
    question: null,
    summary,
    observedAt,
  });
  const world = (state: ReturnType<typeof report>) =>
    useQgStore.getState().applyWorld({
      demo: true,
      staleHours: 4,
      agents: SEED_WORLD.agents,
      states: Object.values({ ...useQgStore.getState().states, [state.agentId]: state }),
      messages: [],
      events: [],
      validations: [],
      leoMessages: [],
      inbox: [],
      liveData: {},
    });
  // What VoiceReplies does each time the store changes.
  const replyMemory: Asked = new Map();
  const replies = () => {
    const store = useQgStore.getState();
    const next = planAnnouncements(store.states, store.validations, store.spokenKeys, replyMemory, Date.now());
    for (const [key, value] of next.marks) store.markVoiceSpoken(key, value);
    for (const item of next.muted) markAnnounced(item.agentId, item.ids);
    for (const item of next.say) announce(item.spoken, item.agentId, item.ids);
  };
  const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
  const hear = async (run: () => void | Promise<void>, ms?: number) => {
    uttered.length = 0;
    await run();
    await settle(ms);
    return [...uttered];
  };
  const once = ["Caroline, Juridique.", "Mise à jour du dossier Zorglub."];

  stopSpeech();
  const before = report("2030-01-15T08:00:00.000Z", "Ancien point Zorglub.");
  world(before);
  replies();
  const live = report("2030-01-15 09:00:00.123456+00");
  const reloaded = report("2030-01-15T09:00:00.123456+00:00");
  equal("temps réel : annoncé une fois", await hear(() => {
    useQgStore.getState().applyRemoteState(live);
    replies();
  }), once);
  equal("rechargement, autre écriture de la date : muet", await hear(() => {
    world(reloaded);
    replies();
  }), []);
  equal("rechargement périmé puis à jour : muet", await hear(() => {
    for (const state of [before, reloaded, live, report("2030-01-15T09:00:00.123Z")]) {
      world(state);
      replies();
    }
  }), []);
  // What the desk panel does, by id or external id, after the announcement ended.
  equal("panneau ouvert, fermé, rouvert : muet", await hear(() => {
    const ids = [stateMessageId(reloaded)];
    announce("Mise à jour du dossier Zorglub.", caroline.id, ids)();
    announce("Mise à jour du dossier Zorglub.", caroline.externalId.toUpperCase(), ids);
  }), []);
  equal("réécoute manuelle à chaque clic", await hear(async () => {
    speakFrench(reloaded.summary, caroline.id);
    await settle();
    speakFrench(reloaded.summary, caroline.id);
  }), [...once, ...once]);
  equal("même texte, plus tard : annoncé", await hear(() => {
    world(report("2030-01-15T10:00:00.000Z"));
    replies();
  }), once);
  equal("même texte, autre agent : annoncé", await hear(() => {
    world(report("2030-01-15T10:00:00.000Z", "Mise à jour du dossier Zorglub.", olivia.id));
    replies();
  }), ["Olivia, Data.", "Mise à jour du dossier Zorglub."]);
  equal("effet rejoué avant le son : entendu une fois", await hear(() => {
    announce("Point Zorglub.", caroline.id, ["d1"])();
    announce("Point Zorglub.", caroline.id, ["d1"]);
  }), ["Caroline, Juridique.", "Point Zorglub."]);
  equal("retiré de la file sans avoir été dit : redit", await hear(() => {
    announce("Premier point.", olivia.id, ["e1"]);
    announce("Point Zorglub.", caroline.id, ["e2"])();
    announce("Point Zorglub.", caroline.id, ["e2"]);
  }), ["Olivia, Data.", "Premier point.", "Caroline, Juridique.", "Point Zorglub."]);

  // Démo : la réponse d'un agent à Léo est dite en entier, une fois.
  const request = "vérifie le dossier Zorglub. Puis la suite. Et la fin";
  const answer = await hear(async () => {
    await useQgStore.getState().sendVoice(`Caroline, ${request}`);
    await settle(1_000);
    replies();
  });
  const full = useQgStore.getState().voiceLine;
  equal("réponse démo entière, une fois", answer.join(" "), withSpokenIntro(full, caroline, true).replace(/\s+/g, " "));
  equal("réponse démo : bien la suite du message", full.includes("Et la fin"), true);

  await say("   ", olivia.id);
  equal("texte vide muet", [uttered, requested], [[], []]);

  stopSpeech();

  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log(`speech : ${checks} vérifications ok`);
}

void main();
