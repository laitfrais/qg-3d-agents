import { FEMALE_AGENTS } from "./avatar-looks";
import { GROK_BOT_ID } from "./ids";
import { withSpokenIntro } from "./speech-intro";
import { useQgStore } from "./store";
import { speakerGender, voiceSlot } from "./tts-voices";

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

let speakGeneration = 0;
let currentAudio: HTMLAudioElement | null = null;
let neuralAvailable: boolean | null = null;

/** `claims` of an automatic announcement; `heard` once sound has been asked for. */
type Utterance = { agentKey: string; sentences: string[]; claims: string[]; heard: boolean };
let current: Utterance | null = null;
let queue: Utterance[] = [];
/** Messages already announced. Outlives playback, components and reloads. */
const said = new Set<string>();

/** One key per agent, whether named by id or external id, in any case. */
function canonicalAgent(agentId: string): string {
  const wanted = agentId.trim().toLowerCase();
  if (wanted === "grok-bot" || wanted === GROK_BOT_ID) return "grok-bot";
  const agent = useQgStore.getState().agents.find((item) => item.id.toLowerCase() === wanted || item.externalId.toLowerCase() === wanted);
  return agent ? agent.externalId.toLowerCase() : wanted;
}

function claimsFor(agentId: string, ids: string[]): string[] {
  const agent = canonicalAgent(agentId);
  return ids.map((id) => `${agent}#${id}`);
}

/** These messages count as announced, without saying anything. */
export function markAnnounced(agentId: string, ids: string[]) {
  for (const claim of claimsFor(agentId, ids)) said.add(claim);
}

/** Dropped before any sound: it was never announced. */
function release(item: Utterance) {
  if (!item.heard) for (const claim of item.claims) said.delete(claim);
}

function frenchVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("fr"));
}

function whenVoicesReady(): Promise<SpeechSynthesisVoice[]> {
  const ready = frenchVoices();
  if (ready.length > 0 || typeof window === "undefined" || !window.speechSynthesis) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const finish = () => resolve(frenchVoices());
    window.speechSynthesis.addEventListener("voiceschanged", finish, { once: true });
    window.setTimeout(finish, 700);
  });
}

function voiceScore(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  if (/natural|online/.test(name)) return 3;
  if (/google français|google francais/.test(name)) return 2;
  return 1;
}

function looksFemale(voice: SpeechSynthesisVoice): boolean {
  return /denise|eloise|vivienne|hortense|julie|marie|am[eé]lie|audrey|female|femme|caroline|celine|léa|lea/i.test(voice.name);
}

function looksMale(voice: SpeechSynthesisVoice): boolean {
  return /henri|remy|rémy|paul|thomas|nicolas|claude|male|homme|alain/i.test(voice.name);
}

function pickBrowserVoice(voices: SpeechSynthesisVoice[], agentKey: string): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const ranked = [...voices].sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name));
  const female = speakerGender(agentKey) === "female" || FEMALE_AGENTS.has(agentKey);
  const gendered = ranked.filter((voice) => (female ? looksFemale(voice) && !looksMale(voice) : looksMale(voice) && !looksFemale(voice)));
  const pool = gendered.length > 0 ? gendered : ranked;
  return pool[voiceSlot(agentKey) % pool.length] ?? ranked[0] ?? null;
}

const GROK_BOT = { name: "Grok Bot", shortRole: "", roleLabel: "" };

/** Voice key, and the text to say: introduced when the speaker is known. */
function prepareSpeech(text: string, agentId: string): { agentKey: string; spoken: string } {
  if (agentId === "grok-bot" || agentId === GROK_BOT_ID) {
    return { agentKey: "grok-bot", spoken: withSpokenIntro(text, GROK_BOT) };
  }
  const agent = useQgStore.getState().agents.find((item) => item.id === agentId || item.externalId === agentId);
  if (!agent) return { agentKey: agentId, spoken: text };
  const female = speakerGender(agent.externalId) === "female" || FEMALE_AGENTS.has(agent.externalId);
  return { agentKey: agent.externalId, spoken: withSpokenIntro(text, agent, female) };
}

export function splitSpeech(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?…;:])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function speakBrowser(item: Utterance, generation: number): Promise<void> {
  const { sentences, agentKey } = item;
  if (typeof window === "undefined" || !window.speechSynthesis) return Promise.resolve();
  return whenVoicesReady().then(
    (voices) =>
      new Promise<void>((done) => {
        if (generation !== speakGeneration) return done();
        const voice = pickBrowserVoice(voices, agentKey);
        const speakNext = (index: number) => {
          if (generation !== speakGeneration || index >= sentences.length) return done();
          const utter = new SpeechSynthesisUtterance(sentences[index]);
          utter.lang = "fr-FR";
          utter.voice = voice;
          utter.pitch = 1;
          utter.rate = 1;
          // Some browsers never report the end: the queue must not stay stuck.
          let over = false;
          const next = () => {
            if (over) return;
            over = true;
            window.clearTimeout(watchdog);
            speakNext(index + 1);
          };
          const watchdog = window.setTimeout(next, 4000 + sentences[index].length * 120);
          utter.onend = next;
          utter.onerror = next;
          item.heard = true;
          window.speechSynthesis.speak(utter);
        };
        speakNext(0);
      }),
  );
}

async function speakNeural(item: Utterance, generation: number): Promise<boolean> {
  const { agentKey } = item;
  const text = item.sentences.join(" ");
  if (neuralAvailable === false) return false;
  try {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, agentId: agentKey }),
    });
    if (response.status === 204) {
      neuralAvailable = false;
      return false;
    }
    if (!response.ok) return false;
    const blob = await response.blob();
    if (generation !== speakGeneration || blob.size < 32) return false;
    neuralAvailable = true;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    currentAudio = audio;
    const failed = await new Promise<boolean>((resolve) => {
      audio.onended = () => resolve(false);
      audio.onerror = () => resolve(true);
      item.heard = true;
      void audio.play().catch(() => resolve(true));
    });
    URL.revokeObjectURL(url);
    if (currentAudio === audio) currentAudio = null;
    // Nothing was heard: let the browser voice say it. Once started, never repeat it.
    return !failed || audio.currentTime > 0;
  } catch {
    return false;
  }
}

function utterance(text: string, agentId: string): Utterance | null {
  if (typeof window === "undefined" || !text.trim()) return null;
  const { agentKey, spoken } = prepareSpeech(text, agentId);
  const sentences = splitSpeech(spoken);
  return sentences.length > 0 ? { agentKey, sentences, claims: [], heard: false } : null;
}

function play(item: Utterance) {
  current = item;
  const generation = speakGeneration;
  void speakNeural(item, generation)
    .then((played) => {
      if (!played && generation === speakGeneration) return speakBrowser(item, generation);
    })
    .then(() => {
      if (generation !== speakGeneration) return;
      current = null;
      const next = queue.shift();
      if (next) play(next);
    });
}

/** Says it now: whatever was playing or waiting is dropped. */
export function speakFrench(text: string, agentId: string) {
  const item = utterance(text, agentId);
  if (!item) return;
  stopSpeech();
  play(item);
}

/**
 * Automatic announcement: waits its turn, and each message in `ids` is announced
 * once only. Manual replays go through `speakFrench`. Returns how to withdraw it.
 */
export function announce(text: string, agentId: string, ids: string[]): () => void {
  const item = utterance(text, agentId);
  const claims = claimsFor(agentId, ids);
  if (!item || claims.some((claim) => said.has(claim))) {
    // Partly known: the rest is covered by what was already said.
    if (item) markAnnounced(agentId, ids);
    return () => undefined;
  }
  item.claims = claims;
  for (const claim of claims) said.add(claim);
  if (current) queue.push(item);
  else play(item);
  return () => {
    if (current !== item) {
      if (!queue.includes(item)) return;
      queue = queue.filter((other) => other !== item);
      release(item);
      return;
    }
    const waiting = queue;
    queue = [];
    stopSpeech();
    queue = waiting;
    const next = queue.shift();
    if (next) play(next);
  };
}

export function stopSpeech() {
  speakGeneration += 1;
  for (const item of [current, ...queue]) if (item) release(item);
  current = null;
  queue = [];
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
}

export function speechRecognitionAvailable(): boolean {
  if (typeof window === "undefined") return false;
  const host = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return Boolean(host.SpeechRecognition || host.webkitSpeechRecognition);
}

export function startDictation(onText: (text: string) => void, onEnd: () => void): () => void {
  const host = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
  if (!Ctor) {
    onEnd();
    return () => undefined;
  }
  const rec = new Ctor();
  rec.lang = "fr-FR";
  rec.interimResults = false;
  rec.continuous = false;
  rec.onresult = (event) => {
    const said = event.results[0]?.[0]?.transcript?.trim();
    if (said) onText(said);
  };
  rec.onerror = () => onEnd();
  rec.onend = () => onEnd();
  rec.start();
  return () => rec.stop();
}

export function startPushToTalk(
  onPartial: (text: string) => void,
  onFinal: (text: string) => void,
  onError: (message: string) => void,
): { stop: () => void } {
  const host = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
  if (!Ctor) {
    onError("La dictée vocale demande Chrome ou Edge.");
    onFinal("");
    return { stop: () => undefined };
  }

  let latest = "";
  let stopped = false;
  const rec = new Ctor();
  rec.lang = "fr-FR";
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = (event) => {
    let text = "";
    for (let i = 0; i < event.results.length; i += 1) {
      text += event.results[i]?.[0]?.transcript ?? "";
    }
    latest = text.trim();
    if (latest) onPartial(latest);
  };
  rec.onerror = () => {
    if (!stopped) onError("Micro indisponible. Autorise le micro dans le navigateur.");
    if (stopped) onFinal(latest);
  };
  rec.onend = () => {
    if (stopped) onFinal(latest);
  };
  try {
    rec.start();
  } catch {
    onError("Impossible de démarrer le micro.");
    onFinal("");
  }
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        rec.stop();
      } catch {
        onFinal(latest);
      }
    },
  };
}
