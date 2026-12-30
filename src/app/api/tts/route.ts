import { requireIdentity } from "../../../../cursor/identity";
import {
  ELEVEN_FEMALE,
  ELEVEN_MALE,
  OPENAI_FEMALE,
  OPENAI_MALE,
  speakerGender,
  voiceSlot,
} from "@/lib/tts-voices";

const cache = new Map<string, ArrayBuffer>();
const CACHE_LIMIT = 40;
/** 1200 characters of message, plus the spoken introduction added by the client. */
const TEXT_LIMIT = 1400;

function cacheKey(provider: string, voice: string, text: string): string {
  return `${provider}:${voice}:${text}`;
}

function remember(key: string, bytes: ArrayBuffer) {
  cache.set(key, bytes);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

function audioResponse(bytes: ArrayBuffer): Response {
  return new Response(bytes, {
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=3600",
    },
  });
}

async function elevenLabs(text: string, voice: string, key: string): Promise<ArrayBuffer | null> {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "audio/mpeg",
      "xi-api-key": key,
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      language_code: "fr",
    }),
  });
  if (!response.ok) return null;
  return response.arrayBuffer();
}

async function openAiSpeech(text: string, voice: string, key: string): Promise<ArrayBuffer | null> {
  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice,
      input: text,
      instructions: "Parle en français, d'un ton naturel, calme et fluide.",
    }),
  });
  if (!response.ok) return null;
  return response.arrayBuffer();
}

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const agentId = typeof body?.agentId === "string" ? body.agentId.trim() : "grok-bot";
  if (!text || text.length > TEXT_LIMIT) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  const elevenKey = process.env.ELEVENLABS_API_KEY?.trim() ?? "";
  const openAiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (!elevenKey && !openAiKey) return new Response(null, { status: 204 });

  const female = speakerGender(agentId) === "female";
  const slot = voiceSlot(agentId);
  const provider = elevenKey ? "elevenlabs" : "openai";
  const voice = elevenKey
    ? (female ? ELEVEN_FEMALE : ELEVEN_MALE)[slot % (female ? ELEVEN_FEMALE.length : ELEVEN_MALE.length)]
    : (female ? OPENAI_FEMALE : OPENAI_MALE)[slot % (female ? OPENAI_FEMALE.length : OPENAI_MALE.length)];

  const key = cacheKey(provider, voice, text);
  const cached = cache.get(key);
  if (cached) return audioResponse(cached);

  const bytes = elevenKey ? await elevenLabs(text, voice, elevenKey) : await openAiSpeech(text, voice, openAiKey);
  if (!bytes || bytes.byteLength < 32) return new Response(null, { status: 204 });
  remember(key, bytes);
  return audioResponse(bytes);
}
