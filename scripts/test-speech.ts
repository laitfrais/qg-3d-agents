import { GROK_BOT_ID } from "../src/lib/ids";
import { SEED_WORLD } from "../src/lib/seed-world";
import { speakFrench, stopSpeech } from "../src/lib/speech";
import { withSpokenIntro } from "../src/lib/speech-intro";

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
