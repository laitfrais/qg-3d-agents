import { createHash } from "node:crypto";
import { requireIdentity } from "../../../../cursor/identity";
import { isArrivalAnnouncement } from "@/lib/tts-arrival";
import { getServiceClient } from "@/lib/server/supabase";

/** Charlotte: one premade multilingual voice, spoken in French. */
const VOICE_ID = "XB0fDUnXU5powFXDhCwa";
const MODEL_ID = "eleven_flash_v2_5";
const BUCKET = "qg-tts";

const memory = new Map<string, ArrayBuffer>();
const MEMORY_LIMIT = 40;

function textHash(text: string): string {
  return createHash("sha256").update(`${MODEL_ID}\n${VOICE_ID}\n${text}`).digest("hex");
}

function remember(hash: string, bytes: ArrayBuffer) {
  memory.set(hash, bytes);
  if (memory.size > MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

function audioResponse(bytes: ArrayBuffer): Response {
  return new Response(bytes, {
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=86400",
    },
  });
}

async function readStored(hash: string): Promise<ArrayBuffer | null> {
  const supabase = getServiceClient();
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(`${hash}.mp3`);
  if (error || !data) return null;
  const bytes = await data.arrayBuffer();
  return bytes.byteLength >= 32 ? bytes : null;
}

async function writeStored(hash: string, bytes: ArrayBuffer) {
  const supabase = getServiceClient();
  if (!supabase) return;
  await supabase.storage.from(BUCKET).upload(`${hash}.mp3`, bytes, {
    contentType: "audio/mpeg",
    upsert: true,
  });
}

async function elevenLabs(text: string, key: string): Promise<ArrayBuffer | null> {
  const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "audio/mpeg",
      "xi-api-key": key,
    },
    body: JSON.stringify({
      text,
      model_id: MODEL_ID,
      language_code: "fr",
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
  // Only the queue-arrival sentence may spend ElevenLabs credits.
  if (body?.purpose !== "arrival" || !isArrivalAnnouncement(text)) {
    return Response.json({ error: "payload_invalide" }, { status: 400 });
  }

  const key = process.env.ELEVENLABS_API_KEY?.trim() ?? "";
  if (!key) return new Response(null, { status: 204 });

  const hash = textHash(text);
  const cached = memory.get(hash) ?? (await readStored(hash));
  if (cached) {
    remember(hash, cached);
    return audioResponse(cached);
  }

  const bytes = await elevenLabs(text, key);
  if (!bytes || bytes.byteLength < 32) return new Response(null, { status: 502 });
  remember(hash, bytes);
  await writeStored(hash, bytes);
  return audioResponse(bytes);
}
