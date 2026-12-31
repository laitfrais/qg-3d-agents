/** Piper in the browser. The French model is fetched once, then kept in OPFS. */

export const PIPER_VOICE = "fr_FR-siwis-medium" as const;
/** Model plus its config, as served to the browser on the first announcement. */
export const PIPER_MODEL_BYTES = 63_201_294 + 4_875;

let loading: Promise<typeof import("@diffusionstudio/vits-web")> | null = null;

function library() {
  loading ??= import("@diffusionstudio/vits-web");
  return loading;
}

/** WAV of one arrival sentence, or null when the model cannot load or speak. */
export async function renderArrival(text: string): Promise<Blob | null> {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
  try {
    const tts = await library();
    const wav = await tts.predict({ text, voiceId: PIPER_VOICE });
    return wav.size >= 32 ? wav : null;
  } catch {
    loading = null;
    return null;
  }
}
