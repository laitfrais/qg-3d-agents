import { arrivalAnnouncement, planArrivals, shortSubject } from "../src/lib/announce";
import { isAwaitingLeo } from "../src/lib/awaiting";
import { SEED_WORLD } from "../src/lib/seed-world";
import { announce, speakFrench, stopSpeech } from "../src/lib/speech";
import { isArrivalAnnouncement } from "../src/lib/tts-arrival";
import { useQgStore } from "../src/lib/store";
import type { AgentStateRecord, ValidationItem } from "../src/lib/types";

const failures: string[] = [];
let checks = 0;
function equal(name: string, actual: unknown, expected: unknown) {
  checks += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: ${JSON.stringify(actual)} au lieu de ${JSON.stringify(expected)}`);
  }
}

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
    const payload = JSON.parse(init.body) as { text: string; purpose?: string };
    requested.push(`${payload.purpose ?? ""}:${payload.text}`);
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

const at = (minutes: number) => new Date(Date.UTC(2026, 2, 2, 9, minutes)).toISOString();

function state(agentId: string, status: AgentStateRecord["status"], minutes: number, question: string | null = null): AgentStateRecord {
  return {
    agentId, status, needsInput: status === "needs_input", summary: question ?? "Point.", reason: "", source: "test",
    link: null, question, observedAt: at(minutes), expiresAt: null, seenAt: null,
  };
}

function file(agentId: string, id: string, title: string, minutes: number): ValidationItem {
  return {
    id, agentId, title, summary: "", link: null, kind: "document",
    status: "pending", leoComment: "", createdAt: at(minutes), decidedAt: null,
  };
}

async function main() {
  const olivia = SEED_WORLD.agents.find((agent) => agent.name === "Olivia")!;
  const caroline = SEED_WORLD.agents.find((agent) => agent.name === "Caroline")!;

  server = "ok";
  await say("Olivia a une question sur le questionnaire.", olivia.id);
  equal("lecture manuelle : pas d'appel ElevenLabs", requested, []);
  equal("lecture manuelle : voix du navigateur", [played, uttered], [0, ["Olivia a une question sur le questionnaire."]]);

  const hearArrival = async (mode: typeof server) => {
    server = mode;
    uttered.length = 0;
    requested.length = 0;
    played = 0;
    stopSpeech();
    announce("Olivia a une question sur le questionnaire.", olivia.id, [`tts-${mode}-${checks}`]);
    await new Promise((resolve) => setTimeout(resolve, 40));
  };

  await hearArrival("error");
  equal("arrivée, erreur serveur : texte d'arrivée seulement", requested, ["arrival:Olivia a une question sur le questionnaire."]);
  equal("arrivée, erreur serveur : repli navigateur", [played, uttered], [0, ["Olivia a une question sur le questionnaire."]]);

  await hearArrival("blocked");
  equal("arrivée, lecture refusée : repli navigateur", [played, uttered], [0, ["Olivia a une question sur le questionnaire."]]);

  await hearArrival("ok");
  equal("arrivée : voix serveur", requested, ["arrival:Olivia a une question sur le questionnaire."]);
  equal("arrivée : pas de seconde lecture", [played, uttered], [1, []]);

  await hearArrival("cut");
  equal("arrivée coupée en cours : pas de répétition", [played, uttered], [1, []]);

  await hearArrival("off");
  equal("arrivée sans clé : repli navigateur", [requested, uttered], [["arrival:Olivia a une question sur le questionnaire."], ["Olivia a une question sur le questionnaire."]]);

  equal("phrase d'arrivée acceptée", isArrivalAnnouncement("Caroline a besoin de ta validation pour le loyer."), true);
  equal("phrase de question acceptée", isArrivalAnnouncement("Olivia a une question sur le questionnaire."), true);
  equal("réponse libre refusée", isArrivalAnnouncement("Vérifie le dossier Zorglub."), false);

  equal("sujet court", shortSubject("Brouillon du questionnaire des bénévoles prêt à relire."), "le questionnaire des bénévoles");
  equal(
    "phrase de question",
    arrivalAnnouncement("Olivia", "question", shortSubject("Brouillon du questionnaire des bénévoles prêt à relire.")),
    "Olivia a une question sur le questionnaire des bénévoles.",
  );
  equal(
    "phrase de dossier",
    arrivalAnnouncement("Caroline", "validation", shortSubject("Modèle de document interne")),
    "Caroline a besoin de ta validation pour le modèle de document interne.",
  );
  equal("sujet vide : rien à dire", arrivalAnnouncement("Olivia", "question", ""), "");
  equal("sujet vide après coupe", shortSubject("   "), "");

  const spokenKeys: Record<string, string> = {};
  const plan = (
    states: AgentStateRecord[],
    files: ValidationItem[],
    cleared: Record<string, string> = {},
  ) => {
    const byId = Object.fromEntries(states.map((item) => [item.agentId, item]));
    const result = planArrivals(
      SEED_WORLD.agents,
      byId,
      files,
      cleared,
      spokenKeys,
      (agentId) => isAwaitingLeo(agentId, byId[agentId], files, cleared[agentId]),
    );
    Object.assign(spokenKeys, Object.fromEntries(result.marks));
    return result.say.map((item) => item.spoken);
  };

  const asking = state(olivia.id, "needs_input", 10, "Brouillon du questionnaire prêt à relire.");
  equal("arrivée d'une question", plan([asking], []), ["Olivia a une question sur le questionnaire."]);
  equal("déjà en file : muet", plan([asking], []), []);
  equal("changement de statut hors file : muet", plan([state(olivia.id, "working", 11)], []), []);
  equal("retour avec une nouvelle question", plan([state(olivia.id, "needs_input", 12, "Et le bail du local ?")], []), [
    "Olivia a une question sur le bail du local.",
  ]);

  const dossier = file(caroline.id, "v1", "Modèle de document interne", 8);
  equal("arrivée pour un dossier", plan([], [dossier]), ["Caroline a besoin de ta validation pour le modèle de document interne."]);
  equal("second dossier pendant l'attente : muet", plan([], [dossier, file(caroline.id, "v2", "Bail du local", 9)]), []);
  equal(
    "réponse : le dossier ne ramène pas l'agent",
    plan([], [dossier], { [caroline.id]: at(11) }),
    [],
  );
  equal(
    "nouveau dossier après la réponse",
    plan([], [dossier, file(caroline.id, "v3", "Avenant du bail", 12)], { [caroline.id]: at(11) }),
    ["Caroline a besoin de ta validation pour l'avenant du bail."],
  );

  server = "off";
  const listen = async (run: () => void) => {
    stopSpeech();
    uttered.length = 0;
    run();
    await new Promise((resolve) => setTimeout(resolve, 60));
    return uttered;
  };
  equal(
    "deux arrivées à la suite, sans intro",
    await listen(() => {
      announce("Olivia a une question sur le bail.", olivia.id, ["a1"]);
      announce("Olivia a une question sur le bail.", olivia.id, ["a1"]);
      announce("Caroline a besoin de ta validation pour le loyer.", caroline.id, ["a2"]);
    }),
    ["Olivia a une question sur le bail.", "Caroline a besoin de ta validation pour le loyer."],
  );
  equal(
    "annonce retirée seule",
    await listen(() => {
      const cancel = announce("Olivia a une question sur le bail.", olivia.id, ["b1"]);
      announce("Caroline a besoin de ta validation pour le loyer.", caroline.id, ["b2"]);
      cancel();
    }),
    ["Caroline a besoin de ta validation pour le loyer."],
  );

  const world = (states: AgentStateRecord[], files: ValidationItem[] = [], queueReplies: Record<string, string> = {}) =>
    useQgStore.getState().applyWorld({
      demo: true,
      staleHours: 4,
      agents: SEED_WORLD.agents,
      states,
      queueReplies,
      messages: [],
      events: [],
      validations: files,
      leoMessages: [],
      inbox: [],
      liveData: {},
    });
  const replies = () => {
    const store = useQgStore.getState();
    const next = planArrivals(store.agents, store.states, store.validations, store.queueClearedAt, store.spokenKeys, (agentId) =>
      isAwaitingLeo(agentId, store.states[agentId], store.validations, store.queueClearedAt[agentId]),
    );
    for (const [key, value] of next.marks) store.markVoiceSpoken(key, value);
    for (const item of next.say) announce(item.spoken, item.agentId, item.ids);
  };
  const settle = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
  const hear = async (run: () => void | Promise<void>, ms?: number) => {
    uttered.length = 0;
    await run();
    await settle(ms);
    return [...uttered];
  };

  stopSpeech();
  useQgStore.setState({ spokenKeys: {}, voiceWorldPrimed: false, queueClearedAt: {}, repliedAt: {} });
  world([asking], [dossier]);
  equal("chargement : les agents déjà en file ne sont pas annoncés", await hear(() => replies()), []);
  equal("rechargement : toujours muet", await hear(() => {
    world([asking], [dossier]);
    replies();
  }), []);
  equal("nouvelle question pendant l'attente : muet", await hear(() => {
    world([state(olivia.id, "needs_input", 20, "Peux-tu valider le budget du tournoi ?")], [dossier]);
    replies();
  }), []);
  equal("réponse de Léo : l'agent part, rien n'est dit", await hear(() => {
    useQgStore.getState().markReplied(olivia.id);
    replies();
  }), []);
  equal("nouvelle question après la réponse", await hear(() => {
    const later = { ...state(olivia.id, "needs_input", 21, "Peux-tu valider le budget du tournoi ?"), observedAt: new Date(Date.now() + 60_000).toISOString() };
    world([later], [dossier]);
    replies();
  }), ["Olivia a une question sur le budget du tournoi."]);
  equal("sans réponse, Caroline reste en file pour son dossier", isAwaitingLeo(caroline.id, useQgStore.getState().states[caroline.id], useQgStore.getState().validations, useQgStore.getState().queueClearedAt[caroline.id]), true);

  useQgStore.getState().markReplied(caroline.id);
  equal("après réponse, le dossier en attente ne fait plus venir Caroline", isAwaitingLeo(caroline.id, useQgStore.getState().states[caroline.id], [dossier], useQgStore.getState().queueClearedAt[caroline.id]), false);

  const answer = await hear(async () => {
    await useQgStore.getState().sendVoice(`Caroline, vérifie le dossier Zorglub.`);
    await settle(1_000);
    replies();
  }, 1_100);
  equal("réponse démo : rien n'est dit", answer, []);

  requested.length = 0;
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
