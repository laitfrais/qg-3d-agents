"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { speechRecognitionAvailable, startPushToTalk } from "@/lib/speech";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

export type VoiceNote = { file: File; durationMs: number; transcript: string | null };
export type StopAction = "keep" | "send" | "cancel";

/** Note vocale : MediaRecorder, avec transcription en direct quand le navigateur la propose. */
export function useVoiceRecorder(onDone: (note: VoiceNote, action: "keep" | "send") => void) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [transcript, setTranscript] = useState("");
  const session = useRef<{ recorder: MediaRecorder; stream: MediaStream; speech: { stop: () => void } | null } | null>(null);
  const action = useRef<StopAction>("cancel");
  const spoken = useRef("");
  const starting = useRef(false);
  const alive = useRef(true);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const stop = useCallback((next: StopAction) => {
    const current = session.current;
    if (!current || current.recorder.state === "inactive") return;
    action.current = next;
    current.speech?.stop();
    current.recorder.stop();
  }, []);

  const start = useCallback(async () => {
    if (session.current || starting.current) return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Ce navigateur ne permet pas d'enregistrer une note vocale.");
      return;
    }
    starting.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error("Micro indisponible. Autorise le micro dans le navigateur.");
      return;
    } finally {
      starting.current = false;
    }
    if (!alive.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    spoken.current = "";
    setTranscript("");
    setElapsed(0);
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt), 250);
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      const durationMs = Date.now() - startedAt;
      const chosen = action.current;
      action.current = "cancel";
      session.current = null;
      setRecording(false);
      if (chosen === "cancel" || chunks.length === 0) return;
      // La dictée livre ses derniers mots juste après son arrêt.
      window.setTimeout(() => {
        const type = (recorder.mimeType || mimeType || "audio/webm").split(";")[0];
        const extension = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm";
        const stamp = new Date(startedAt).toTimeString().slice(0, 8).replace(/:/g, "h").slice(0, 5);
        const file = new File(chunks, `note-vocale-${stamp}.${extension}`, { type });
        done.current({ file, durationMs, transcript: spoken.current.trim() || null }, chosen);
      }, 400);
    };
    const remember = (text: string) => {
      if (!text) return;
      spoken.current = text;
      setTranscript(text);
    };
    recorder.start();
    const speech = speechRecognitionAvailable() ? startPushToTalk(remember, remember, () => undefined) : null;
    session.current = { recorder, stream, speech };
    setRecording(true);
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop("cancel");
    };
  }, [stop]);

  return { recording, elapsed, transcript, start, stop };
}
