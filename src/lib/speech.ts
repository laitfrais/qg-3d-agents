import { FEMALE_AGENTS } from "./avatar-looks";

type SpeechRec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function frenchVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("fr"));
}

export function speakFrench(text: string, agentId: string) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "fr-FR";
  const female = FEMALE_AGENTS.has(agentId);
  const voices = frenchVoices();
  const named = voices.find((voice) =>
    female
      ? /female|femme|hortense|julie|marie|am[eé]lie|audrey|denise/i.test(voice.name)
      : /male|homme|thomas|paul|nicolas|henri|claude/i.test(voice.name),
  );
  utter.voice = named ?? voices[0] ?? null;
  utter.pitch = female ? 1.12 : 0.92;
  utter.rate = 1;
  window.speechSynthesis.speak(utter);
}

export function stopSpeech() {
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
