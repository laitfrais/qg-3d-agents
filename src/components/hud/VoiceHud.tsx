"use client";

import { useEffect, useRef, useState } from "react";

import { MessageCircle, Mic, Volume2, X } from "lucide-react";
import { ATTACHMENT_PLACEHOLDER } from "@/lib/chat";
import { isShortened, planAnnouncements, type Announcement, type Asked } from "@/lib/announce";
import { useIsTouch } from "@/lib/use-mobile";
import { announce, markAnnounced, speakFrench, speechRecognitionAvailable, startPushToTalk, stopSpeech } from "@/lib/speech";
import { useQgStore } from "@/lib/store";
import type { ValidationItem } from "@/lib/types";

function typingTarget(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  return node.tagName === "INPUT" || node.tagName === "TEXTAREA" || node.isContentEditable;
}

export function VoiceHud() {
  const listening = useQgStore((state) => state.voiceListening);
  const transcript = useQgStore((state) => state.voiceTranscript);
  const targetName = useQgStore((state) => state.voiceTargetName);
  const status = useQgStore((state) => state.voiceStatus);
  const line = useQgStore((state) => state.voiceLine);
  const selected = useQgStore((state) => state.selectedAgentId);
  const agents = useQgStore((state) => state.agents);
  const setVoiceLive = useQgStore((state) => state.setVoiceLive);
  const sendVoice = useQgStore((state) => state.sendVoice);
  const cameraMode = useQgStore((state) => state.cameraMode);
  const walkNearbyId = useQgStore((state) => state.walkNearbyId);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const touch = useIsTouch();
  const shortened = useQgStore((state) => state.shortened);
  const nearby = touch && cameraMode === "fpv" ? agents.find((agent) => agent.id === walkNearbyId) : undefined;
  const session = useRef<{ stop: () => void } | null>(null);
  const held = useRef(false);
  const beginRef = useRef<() => void>(() => undefined);
  const endRef = useRef<() => void>(() => undefined);
  const supported = speechRecognitionAvailable();
  const [hint, setHint] = useState("");

  const selectedName = agents.find((agent) => agent.id === selected)?.name ?? "Grok Bot";

  useEffect(() => {
    const begin = () => {
      if (held.current) return;
      if (!speechRecognitionAvailable()) {
        setHint("La conversation vocale demande Chrome ou Edge.");
        return;
      }
      held.current = true;
      stopSpeech();
      setHint("");
      setVoiceLive(true, "");
      session.current = startPushToTalk(
        (text) => setVoiceLive(true, text),
        (text) => {
          session.current = null;
          held.current = false;
          void sendVoice(text);
        },
        (message) => setHint(message),
      );
    };
    const end = () => {
      if (!held.current) return;
      session.current?.stop();
    };
    const down = (event: KeyboardEvent) => {
      if (event.repeat || typingTarget(event.target)) return;
      if (event.key === " " || event.key.toLowerCase() === "v") {
        event.preventDefault();
        begin();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === " " || event.key.toLowerCase() === "v") end();
    };
    beginRef.current = begin;
    endRef.current = end;
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      session.current?.stop();
    };
  }, [sendVoice, setVoiceLive]);

  return (
    <div
      // Walking on a phone, the bottom-left corner belongs to the joystick.
      className={`pointer-events-none absolute bottom-16 left-1/2 z-20 flex w-[min(92vw,28rem)] -translate-x-1/2 flex-col items-center gap-2 mobile:bottom-[calc(var(--qg-nav)+8px)] ${
        cameraMode === "fpv" ? "mobile:left-auto mobile:right-2 mobile:w-[calc(100vw-9rem)] mobile:max-w-[20rem] mobile:translate-x-0 mobile:items-end" : ""
      }`}
    >
      {listening || transcript || line ? (
        <div className="pointer-events-auto w-full rounded-2xl border border-white/40 bg-[#f6f1e7]/94 px-3 py-2 text-[#2a2118] shadow-sm backdrop-blur-md">
          <div className="flex items-center gap-2 text-[11px] font-medium">
            {listening ? <span className="h-2 w-2 animate-pulse rounded-full bg-[#dc2626]" /> : null}
            <span>{listening ? "Micro ouvert" : status === "idle" ? "Vocal" : status}</span>
            <span className="text-[#6b5b4b]">· {listening ? selectedName : targetName}</span>
          </div>
          <p className="mt-1 text-sm">{listening ? transcript || "Parle, puis relâche." : line || transcript}</p>
        </div>
      ) : null}
      {shortened.length > 0 ? (
        <ul aria-label="Annonces à écouter en entier" className="pointer-events-auto w-full rounded-2xl border border-white/40 bg-[#f6f1e7]/94 px-2 py-1 text-[#2a2118] shadow-sm backdrop-blur-md">
          {shortened.map((item) => (
            <li key={item.key} className="flex items-center gap-1 text-xs">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left mobile:min-h-11"
                aria-label={`Écouter en entier : ${item.spoken}`}
                onClick={() => speakFrench(item.full, item.agentId)}
              >
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {agents.find((agent) => agent.id === item.agentId)?.name ?? "Agent"} · {item.spoken}
                </span>
              </button>
              <button
                type="button"
                className="flex shrink-0 items-center justify-center p-1 mobile:min-h-11 mobile:min-w-11"
                aria-label="Retirer"
                onClick={() => useQgStore.setState({ shortened: useQgStore.getState().shortened.filter((other) => other.key !== item.key) })}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!supported || hint ? (
        <div className="rounded-full bg-[#2a2118]/80 px-3 py-1 text-[11px] text-[#f6e7c1]">
          {hint || "La conversation vocale demande Chrome ou Edge."}
        </div>
      ) : null}
      {/* Touch screens have no "E" key: talking to the nearby agent is a button. */}
      {nearby ? (
        <button
          type="button"
          data-label-avoid
          className="pointer-events-auto flex min-h-11 items-center gap-2 rounded-full bg-[#2a2118] px-4 text-[#f6f1e7] shadow-sm"
          onClick={() => selectAgent(nearby.id)}
        >
          <MessageCircle className="h-4 w-4" />
          <span className="text-sm font-medium">Parler avec {nearby.name}</span>
        </button>
      ) : null}
      <button
        data-label-avoid
        className={`pointer-events-auto flex touch-none select-none [-webkit-touch-callout:none] mobile:min-h-11 mobile:px-4 items-center gap-2 rounded-full border border-white/40 px-3 py-1.5 text-xs shadow-sm backdrop-blur-md ${
          listening ? "bg-[#dc2626] text-white" : "bg-[#f6f1e7]/92 text-[#2a2118]"
        }`}
        onPointerDown={(event) => {
          event.preventDefault();
          beginRef.current();
        }}
        onPointerUp={() => endRef.current()}
        onPointerCancel={() => endRef.current()}
        // A long press must not open the system menu.
        onContextMenu={(event) => event.preventDefault()}
        onPointerLeave={() => {
          if (held.current) endRef.current();
        }}
      >
        <Mic className="h-3.5 w-3.5" />
        {listening ? "Relâche pour envoyer" : touch ? "Maintenir pour parler" : "Maintenir pour parler · V"}
      </button>
    </div>
  );
}

/** The three latest shortened announcements that still stand. */
function keepShortened(fresh: Announcement[], states: string[], pending: ValidationItem[]) {
  const before = useQgStore.getState().shortened;
  const replaced = new Set([...states, ...fresh.map((item) => item.key)]);
  const open = new Set(pending.filter((item) => item.status === "pending").map((item) => `validation:${item.id}`));
  const next = [...fresh.filter(isShortened).reverse(), ...before.filter((item) => !replaced.has(item.key))]
    .filter((item) => !item.key.startsWith("validation:") || open.has(item.key))
    .slice(0, 3);
  if (next.length !== before.length || next.some((item, index) => item !== before[index])) {
    useQgStore.setState({ shortened: next });
  }
}

export function VoiceReplies() {
  const ready = useQgStore((state) => state.ready);
  const states = useQgStore((state) => state.states);
  const validations = useQgStore((state) => state.validations);
  const leoMessages = useQgStore((state) => state.leoMessages);
  const spokenKeys = useQgStore((state) => state.spokenKeys);
  const markVoiceSpoken = useQgStore((state) => state.markVoiceSpoken);
  const primed = useQgStore((state) => state.voicePrimed);
  const asked = useRef<Asked>(new Map());

  useEffect(() => {
    if (!ready || !primed) return;
    // A direct reply goes first and in full; announcements wait behind it.
    const replies = leoMessages.filter((message) => message.kind === "grok_reply" && !message.imported);
    const latest = replies[replies.length - 1];
    if (latest && spokenKeys[`grok:${latest.id}`] !== latest.body) {
      markVoiceSpoken(`grok:${latest.id}`, latest.body);
      // Un envoi de fichiers seuls n'a rien à dire.
      if (latest.body !== ATTACHMENT_PLACEHOLDER) speakFrench(latest.body, "grok-bot");
      useQgStore.setState({
        voiceTargetId: "grok-bot",
        voiceTargetName: "Grok Bot",
        voiceLine: latest.body,
        voiceStatus: latest.deliveredAt ? "transmis" : useQgStore.getState().voiceStatus,
      });
    }
    const plan = planAnnouncements(states, validations, spokenKeys, asked.current, Date.now());
    for (const [key, value] of plan.marks) markVoiceSpoken(key, value);
    keepShortened(plan.shortened, plan.changed, validations);
    for (const item of plan.muted) markAnnounced(item.agentId, item.ids);
    for (const item of plan.say) announce(item.spoken, item.agentId, item.ids);
  }, [leoMessages, markVoiceSpoken, primed, ready, spokenKeys, states, validations]);

  return null;
}
