"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { ArrowDown, Check, CheckCheck, File as FileIcon, Mic, Paperclip, Send, Square, Trash2, X } from "lucide-react";
import { AgentAvatar } from "../AgentAvatar";
import {
  ATTACHMENT_PLACEHOLDER,
  CHAT_MAX_ATTACHMENTS,
  CHAT_MAX_BODY,
  CHAT_MAX_FILE_BYTES,
  formatDuration,
  formatSize,
  isImage,
  type ThreadAttachment,
  type ThreadMessage,
} from "@/lib/chat";
import { demoThread } from "@/lib/chat-demo";
import {
  discardOutgoing,
  drafts,
  loadThreadFor,
  pendingFile,
  retryOutgoing,
  sendChatMessage,
  useChatStore,
  type Outgoing,
  type PendingFile,
} from "@/lib/chat-store";
import { agentDisplayName, isStale } from "@/lib/display";
import { GROK_BOT_ID } from "@/lib/ids";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import { TOUCH_QUERY, useIsTouch } from "@/lib/use-mobile";
import type { ChatMessage, DisplayStatus } from "@/lib/types";
import { Attachment, AudioPlayer } from "./ChatMedia";
import { useVoiceRecorder } from "./useVoiceRecorder";

const NO_MESSAGES: ChatMessage[] = [];
const NO_THREAD: ThreadMessage[] = [];
const NO_OUTBOX: Outgoing[] = [];

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function dayLabel(date: Date): string {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return dayFormat.format(date);
}

/** Fil affiché : serveur en production ; exemple + messages de cet onglet en démo. */
function useThread(agentId: string): { messages: ThreadMessage[]; failed: boolean; loading: boolean } {
  const demoMode = useQgStore((state) => state.demoMode);
  const primed = useQgStore((state) => state.voiceWorldPrimed);
  const local = useQgStore((state) => state.messages[agentId] ?? NO_MESSAGES);
  const leoMessages = useQgStore((state) => state.leoMessages);
  const demoFiles = useChatStore((state) => state.demoFiles);
  const remote = useChatStore((state) => state.threads[agentId]);
  const tick = useChatStore((state) => state.tick);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (demoMode || !primed) return;
    let active = true;
    const load = () => void loadThreadFor(agentId).then((ok) => active && setFailed(!ok));
    load();
    // Filet si le direct est coupé.
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [agentId, demoMode, primed, tick]);

  const demo = useMemo(() => {
    if (!demoMode) return NO_THREAD;
    const fromStore: ThreadMessage[] = local.map((message) => ({
      id: message.id,
      from: message.role === "user" ? "leo" : "agent",
      body: message.content,
      createdAt: message.createdAt,
      deliveredAt: null,
      attachments:
        demoFiles[message.id] ??
        message.attachments.map((item) => ({ id: item.url, name: item.name, mime: item.mime, size: null, durationMs: null, transcript: null, url: item.url })),
    }));
    const fromLeo: ThreadMessage[] = leoMessages
      .filter((message) =>
        agentId === GROK_BOT_ID
          ? message.target === "grok-bot"
          : message.targetAgentId === agentId && ["chat", "answer", "instruction"].includes(message.kind),
      )
      .map((message) => ({
        id: message.id,
        from: message.kind === "grok_reply" ? "agent" : "leo",
        body: message.body,
        createdAt: message.createdAt,
        deliveredAt: message.kind === "grok_reply" ? null : message.deliveredAt,
        attachments: demoFiles[message.id] ?? [],
      }));
    return [...demoThread(agentId), ...fromStore, ...fromLeo].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }, [agentId, demoFiles, demoMode, leoMessages, local]);

  if (demoMode) return { messages: demo, failed: false, loading: false };
  return { messages: remote ?? NO_THREAD, failed, loading: !remote && !failed };
}

function Body({ text }: { text: string }) {
  return (
    <div className="break-words [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-current [&_blockquote]:pl-2 [&_blockquote]:opacity-80 [&_code]:rounded [&_code]:bg-black/10 [&_code]:px-1 [&_code]:text-xs [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:whitespace-pre-wrap [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-black/10 [&_pre]:p-2 [&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:border-current/20 [&_td]:px-1.5 [&_th]:border [&_th]:border-current/20 [&_th]:px-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&>*+*]:mt-1.5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function Bubble({
  message,
  onZoom,
  onLoad,
  status,
}: {
  message: ThreadMessage;
  onZoom: (file: ThreadAttachment) => void;
  onLoad: () => void;
  status?: React.ReactNode;
}) {
  const mine = message.from === "leo";
  const body = message.body === ATTACHMENT_PLACEHOLDER && message.attachments.length > 0 ? "" : message.body;
  return (
    <div data-chat-message={message.from} className={`flex ${mine ? "justify-end pl-10" : "justify-start pr-10"}`}>
      <div
        className={`min-w-0 max-w-full rounded-2xl px-3 py-2 text-[13.5px] leading-5 shadow-sm desk:px-3.5 desk:text-[15px] desk:leading-6 ${
          mine ? "rounded-br-md bg-[#2a2118] text-[#f6f1e7]" : "rounded-bl-md border border-black/10 bg-[#fffdf8] text-[#2a2118]"
        }`}
      >
        <div className="space-y-1.5">
          {message.attachments.map((file) => (
            <Attachment key={file.id} file={file} onDark={mine} body={body} onZoom={onZoom} onLoad={onLoad} />
          ))}
          {body ? <Body text={body} /> : null}
        </div>
        <div className={`mt-0.5 flex items-center justify-end gap-1 text-[10.5px] desk:text-[11px] ${mine ? "text-[#f6f1e7]/65 desk:text-[#f6f1e7]/80" : "text-[#7a6651] desk:text-[#6b5b4b]"}`}>
          <time dateTime={message.createdAt}>{timeFormat.format(new Date(message.createdAt))}</time>
          {status ??
            (mine ? (
              <span className="flex items-center gap-0.5">
                {message.deliveredAt ? <CheckCheck className="h-3 w-3" /> : <Check className="h-3 w-3" />}
                {message.deliveredAt ? "transmis" : "envoyé"}
              </span>
            ) : null)}
        </div>
      </div>
    </div>
  );
}

export function ChatPanel({ agentId }: { agentId: string }) {
  const agent = useQgStore((state) => state.agents.find((item) => item.id === agentId));
  const live = useQgStore((state) => state.states[agentId]);
  const demoMode = useQgStore((state) => state.demoMode);
  const staleHours = useQgStore((state) => state.staleHours);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const markRead = useQgStore((state) => state.markRead);
  const outbox = useChatStore((state) => state.outbox[agentId] ?? NO_OUTBOX);
  const { messages, failed, loading } = useThread(agentId);
  const grok = agentId === GROK_BOT_ID;
  const name = grok ? "Grok Bot" : agent ? agentDisplayName(agent) : "Agent";
  const touch = useIsTouch();

  const [text, setText] = useState(() => drafts.get(agentId)?.text ?? "");
  const [files, setFiles] = useState<PendingFile[]>(() => drafts.get(agentId)?.files ?? []);
  const [dragging, setDragging] = useState(false);
  const [zoom, setZoom] = useState<ThreadAttachment | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [away, setAway] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const atBottom = useRef(true);
  const dragDepth = useRef(0);
  const pressed = useRef(new Set<string>());
  const textRef = useRef(text);
  const filesRef = useRef(files);

  useEffect(() => {
    textRef.current = text;
    filesRef.current = files;
    drafts.set(agentId, { text, files });
  }, [agentId, files, text]);

  const status: DisplayStatus = useMemo(() => {
    if (!live) return "waiting_work";
    const value = effectiveLiveStatus(live.status, live.observedAt);
    return value === "error" ? "error" : value;
  }, [live]);

  const scrollToBottom = useCallback(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, []);
  const stick = useCallback(() => {
    if (atBottom.current) scrollToBottom();
  }, [scrollToBottom]);

  const last = messages[messages.length - 1];
  const lastId = last?.id;
  // Question de l'agent encore sans réponse et absente du bas du fil.
  const question = !grok && !loading && live?.question?.trim();
  const pendingQuestion =
    question &&
    !last?.body.includes(question) &&
    !(last?.from === "leo" && Date.parse(last.createdAt) > Date.parse(live?.observedAt ?? "")) &&
    outbox.length === 0
      ? question
      : null;
  useLayoutEffect(stick, [lastId, pendingQuestion, stick, files.length]);
  useEffect(() => {
    if (lastId) markRead(agentId);
  }, [agentId, lastId, markRead]);

  useEffect(() => {
    if (document.pointerLockElement) document.exitPointerLock();
    // On touch screens the focus would open the keyboard over the conversation.
    if (window.matchMedia(TOUCH_QUERY).matches) return;
    const timer = window.setTimeout(() => textarea.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

  // The keyboard and a growing composer shrink the thread: stay on the last message.
  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const observer = new ResizeObserver(stick);
    observer.observe(node);
    return () => observer.disconnect();
  }, [stick]);

  useLayoutEffect(() => {
    const node = textarea.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight + 2, 140)}px`;
  }, [text]);

  const addFiles = useCallback((list: File[]) => {
    const accepted: PendingFile[] = [];
    for (const file of list) {
      if (file.size > CHAT_MAX_FILE_BYTES) {
        toast.error(`« ${file.name} » est trop gros (${formatSize(file.size)}). Maximum 25 Mo par fichier.`);
      } else if (filesRef.current.length + accepted.length >= CHAT_MAX_ATTACHMENTS) {
        toast.error(`${CHAT_MAX_ATTACHMENTS} fichiers maximum par message.`);
        break;
      } else {
        accepted.push(pendingFile(file));
      }
    }
    if (accepted.length === 0) return;
    atBottom.current = true;
    filesRef.current = [...filesRef.current, ...accepted];
    setFiles(filesRef.current);
    if (!window.matchMedia(TOUCH_QUERY).matches) textarea.current?.focus();
  }, []);

  const submit = useCallback(
    (extra: PendingFile[] = []) => {
      const body = textRef.current.trim();
      const attached = [...filesRef.current, ...extra];
      if (!body && attached.length === 0) return;
      textRef.current = "";
      filesRef.current = [];
      setText("");
      setFiles([]);
      atBottom.current = true;
      void sendChatMessage(agentId, body, attached);
    },
    [agentId],
  );

  const recorder = useVoiceRecorder((note, action) => {
    const pending = pendingFile(note.file, { durationMs: note.durationMs, transcript: note.transcript });
    if (note.file.size > CHAT_MAX_FILE_BYTES) toast.error("Note vocale trop longue (25 Mo maximum).");
    else if (action === "send") submit([pending]);
    else {
      filesRef.current = [...filesRef.current, pending];
      setFiles(filesRef.current);
    }
  });

  const close = useCallback(() => selectAgent(null), [selectAgent]);

  // Coller, déposer à côté du panneau et Échap, où que soit le focus.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data || data.files.length === 0) return;
      const target = event.target as HTMLElement | null;
      const elsewhere = target?.closest("input, textarea") && !target.closest("[data-chat-panel]");
      // Un tableur fournit texte + image : on garde alors le texte.
      if (elsewhere || (data.getData("text/plain") && data.getData("text/html"))) return;
      event.preventDefault();
      const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
      addFiles(
        Array.from(data.files).map((file, index) =>
          file.name && file.name !== "image.png"
            ? file
            : new File([file], `capture-${stamp}${index ? `-${index}` : ""}.${file.type.split("/")[1] || "png"}`, { type: file.type }),
        ),
      );
    };
    // Un fichier lâché hors du panneau ne doit pas remplacer l'application.
    const guard = (event: globalThis.DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
      window.removeEventListener("keydown", onKey);
    };
  }, [addFiles, close]);

  // Les touches tapées ici ne pilotent ni la balade ni le micro « V ».
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    pressed.current.add(event.code);
    if (event.key !== "Escape") return;
    event.preventDefault();
    if (zoom) setZoom(null);
    else if (recorder.recording) recorder.stop("cancel");
    else close();
  };
  // Une touche enfoncée hors du panneau doit pouvoir être relâchée par ses écouteurs.
  const onKeyUp = (event: KeyboardEvent) => {
    if (pressed.current.delete(event.code)) event.stopPropagation();
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  if (!grok && !agent) return null;

  return (
    <div onKeyDown={onKeyDown} onKeyUp={onKeyUp} onKeyPress={(event) => event.stopPropagation()}>
      <section
        data-chat-panel
        data-label-avoid
        aria-label={`Conversation avec ${name}`}
        tabIndex={-1}
        onDragEnter={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(event) => {
          if (hasFiles(event)) event.preventDefault();
        }}
        onDragLeave={(event) => {
          if (!hasFiles(event)) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          addFiles(Array.from(event.dataTransfer.files));
        }}
        className="pointer-events-auto fixed bottom-16 right-3 top-24 z-30 flex w-[min(460px,calc(100%-1.5rem))] desk:w-[var(--qg-chat-w)] flex-col overflow-hidden rounded-2xl border border-white/50 bg-[#f6f1e7] text-[#2a2118] shadow-2xl outline-none mobile:inset-x-0 mobile:bottom-[var(--qg-kb,0px)] mobile:top-[var(--qg-top)] mobile:z-[45] mobile:w-full mobile:rounded-b-none mobile:rounded-t-3xl mobile:border-x-0 mobile:border-b-0 mobile:pl-[env(safe-area-inset-left)] mobile:pr-[env(safe-area-inset-right)] tight:mobile:top-[calc(env(safe-area-inset-top,0px)+var(--qg-vv-top,0px))] tight:mobile:rounded-none"
      >
        <span aria-hidden className="mx-auto mt-1.5 hidden h-1 w-10 shrink-0 rounded-full bg-black/20 mobile:block tight:!hidden" />
        <header className="border-b border-black/10 px-3 py-2 tight:mobile:py-1">
          <div className="flex items-center gap-2.5">
            {agent ? (
              <span className="shrink-0 tight:mobile:hidden">
                <AgentAvatar agent={agent} size={40} />
              </span>
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2a2118] text-sm font-semibold text-[#f6e7c1]">GB</span>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[15px] font-semibold leading-5">{name}</h2>
              <p className="truncate text-xs text-[#6b5b4b]">
                {grok ? (
                  "Terminal du bureau"
                ) : (
                  <>
                    <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[status] }} />
                    <span className="font-medium">{STATUS_LABEL[status]}</span>
                    {!demoMode && isStale(live?.observedAt, staleHours) ? " · Silencieux" : ""}
                    {agent?.roleLabel ? ` · ${agent.roleLabel}` : ""}
                  </>
                )}
              </p>
            </div>
            <button type="button" aria-label="Fermer" title={touch ? undefined : "Fermer (Échap)"} onClick={close} className="rounded-lg p-1.5 hover:bg-black/5 mobile:flex mobile:h-11 mobile:w-11 mobile:items-center mobile:justify-center mobile:rounded-full mobile:bg-black/8">
              <X className="h-4 w-4 mobile:h-5 mobile:w-5" />
            </button>
          </div>
          {!grok ? (
            <div className="mt-1 flex items-baseline gap-2 text-xs mobile:items-center tight:mobile:hidden">
              <button type="button" onClick={() => setExpanded((open) => !open)} className="min-w-0 flex-1 text-left mobile:min-h-11" title="Voir le résumé">
                <span className={`block text-xs ${expanded ? "mobile:max-h-32 mobile:overflow-y-auto" : "truncate mobile:line-clamp-2 mobile:whitespace-normal"}`}>{live?.summary || "Aucun résumé."}</span>
              </button>
              {live?.link ? (
                <a href={live.link} target="_blank" rel="noreferrer" title={live.link} className="shrink-0 font-medium text-[#6d28d9] underline mobile:flex mobile:h-11 mobile:min-w-11 mobile:items-center mobile:justify-center">
                  Lien
                </a>
              ) : null}
            </div>
          ) : null}
        </header>

        <div className="relative min-h-0 flex-1">
          <div
            ref={scroller}
            onScroll={(event) => {
              const node = event.currentTarget;
              atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80;
              setAway(!atBottom.current);
            }}
            className="h-full space-y-2 overflow-y-auto overscroll-contain px-3 py-3"
          >
            {failed ? <p className="text-center text-xs text-[#b91c1c]">Conversation indisponible pour le moment, nouvel essai…</p> : null}
            {messages.length === 0 && outbox.length === 0 && !pendingQuestion ? (
              <p className="text-center text-sm text-[#7a6651]">{loading ? "Chargement…" : "Aucun message pour le moment."}</p>
            ) : null}
            {messages.map((message, index) => {
              const date = new Date(message.createdAt);
              const previous = messages[index - 1];
              const separator = !previous || new Date(previous.createdAt).toDateString() !== date.toDateString();
              return (
                <Fragment key={message.id}>
                  {separator ? (
                    <div className="flex justify-center py-1">
                      <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[11px] font-medium text-[#6b5b4b] first-letter:uppercase">{dayLabel(date)}</span>
                    </div>
                  ) : null}
                  <Bubble message={message} onZoom={setZoom} onLoad={stick} />
                </Fragment>
              );
            })}
            {outbox.map((item) => (
              <Bubble
                key={item.id}
                onZoom={setZoom}
                onLoad={stick}
                message={{
                  id: item.id,
                  from: "leo",
                  body: item.text,
                  createdAt: item.createdAt,
                  deliveredAt: null,
                  attachments: item.files.map((entry) => ({
                    id: entry.key,
                    name: entry.file.name,
                    mime: entry.mime,
                    size: entry.file.size,
                    durationMs: entry.durationMs,
                    transcript: entry.transcript,
                    url: entry.url,
                  })),
                }}
                status={
                  item.error ? (
                    <span className="flex flex-wrap items-center justify-end gap-1.5 text-[#fca5a5]">
                      Échec ({item.error})
                      <button type="button" className="underline mobile:min-h-11 mobile:min-w-11" onClick={() => retryOutgoing(agentId, item.id)}>
                        Réessayer
                      </button>
                      <button type="button" className="underline mobile:min-h-11 mobile:min-w-11" onClick={() => discardOutgoing(agentId, item.id)}>
                        Supprimer
                      </button>
                    </span>
                  ) : (
                    <span>{item.files.length > 0 ? `envoi ${Math.round(item.progress * 100)} %` : "envoi…"}</span>
                  )
                }
              />
            ))}
            {pendingQuestion ? (
              <div data-chat-question className="mr-10 w-fit max-w-full rounded-2xl rounded-bl-md border border-dashed border-[#b45309] bg-[#fff4d6] px-3 py-2 text-[13.5px] leading-5 desk:px-3.5 desk:text-[15px] desk:leading-6">
                <p className="text-[10.5px] font-semibold text-[#b45309]">Question en attente</p>
                <Body text={pendingQuestion} />
              </div>
            ) : null}
          </div>
          {away ? (
            <button
              type="button"
              aria-label="Aller au dernier message"
              onClick={() => {
                atBottom.current = true;
                scrollToBottom();
              }}
              className="absolute bottom-2 right-3 rounded-full border border-black/10 bg-[#fffdf8] p-2 shadow-md mobile:flex mobile:h-11 mobile:w-11 mobile:items-center mobile:justify-center"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <form
          className="border-t border-black/10 bg-[#efe8d8]/70 p-2 mobile:pb-[calc(var(--qg-safe-b)+8px)]"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {files.length > 0 ? (
            <ul className="mb-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto pr-2 pt-2 tight:mobile:max-h-20" aria-label="Pièces jointes à envoyer">
              {files.map((entry) => (
                <li key={entry.key} data-chat-pending className="relative max-w-full mobile:flex mobile:items-center mobile:gap-1">
                  {isImage(entry.mime) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={entry.url} alt={entry.file.name} title={entry.file.name} className="h-16 w-16 rounded-xl border border-black/10 bg-white object-cover" />
                  ) : entry.mime.startsWith("audio/") ? (
                    <div className="min-w-0 rounded-full border border-black/10 bg-white">
                      <AudioPlayer src={entry.url} durationMs={entry.durationMs} onDark={false} />
                    </div>
                  ) : (
                    <div className="flex h-16 w-44 min-w-0 items-center gap-2 rounded-xl border border-black/10 bg-white px-2">
                      <FileIcon className="h-6 w-6 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">{entry.file.name}</span>
                        <span className="block text-[11px] text-[#7a6651]">{formatSize(entry.file.size)}</span>
                      </span>
                    </div>
                  )}
                  {entry.transcript ? <p className="mt-0.5 max-w-64 truncate px-2 text-[11px] italic">{entry.transcript}</p> : null}
                  <button
                    type="button"
                    aria-label={`Retirer ${entry.file.name}`}
                    onClick={() => {
                      URL.revokeObjectURL(entry.url);
                      setFiles((current) => current.filter((item) => item.key !== entry.key));
                    }}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#2a2118] text-[#f6f1e7] mobile:static mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:bg-black/8 mobile:text-[#2a2118]"
                  >
                    <X className="h-3 w-3 mobile:h-5 mobile:w-5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {recorder.recording ? (
            <div data-chat-recording className="space-y-1">
              {recorder.transcript ? <p className="max-h-16 overflow-y-auto px-2 text-xs italic">{recorder.transcript}</p> : null}
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Annuler l'enregistrement" title="Annuler" onClick={() => recorder.stop("cancel")} className="rounded-full p-2 hover:bg-black/5 mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center">
                  <Trash2 className="h-4 w-4" />
                </button>
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#dc2626]" />
                <span className="flex-1 text-sm tabular-nums">{formatDuration(recorder.elapsed)}</span>
                <button type="button" aria-label="Arrêter et réécouter" title="Arrêter et réécouter" onClick={() => recorder.stop("keep")} className="rounded-full border border-black/15 bg-white p-2 mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center">
                  <Square className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Envoyer la note vocale" title="Envoyer" autoFocus onClick={() => recorder.stop("send")} className="rounded-full bg-[#2a2118] p-2 text-[#f6f1e7] mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center">
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-end gap-1.5">
              <input
                ref={picker}
                type="file"
                multiple
                className="hidden"
                data-chat-picker
                onChange={(event) => {
                  addFiles(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
              <button type="button" aria-label="Joindre des fichiers" title="Joindre des fichiers (25 Mo max)" onClick={() => picker.current?.click()} className="rounded-full p-2 hover:bg-black/5 mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center">
                <Paperclip className="h-5 w-5" />
              </button>
              <textarea
                ref={textarea}
                value={text}
                rows={1}
                maxLength={CHAT_MAX_BODY}
                aria-label="Message"
                placeholder="Écrire un message…"
                onChange={(event) => setText(event.target.value)}
                onFocus={() => {
                  if (!touch) return;
                  atBottom.current = true;
                  stick();
                }}
                onKeyDown={(event) => {
                  if (touch || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  submit();
                }}
                className="min-h-9 mobile:min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-black/15 bg-white px-3 py-1.5 text-sm outline-none focus:border-[#d6a23e]"
              />
              <button
                type="button"
                aria-label="Enregistrer une note vocale"
                title="Note vocale"
                onClick={() => void recorder.start()}
                className="rounded-full p-2 hover:bg-black/5 mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center"
              >
                <Mic className="h-5 w-5" />
              </button>
              <button
                type="submit"
                aria-label="Envoyer"
                title={touch ? undefined : "Envoyer (Entrée)"}
                // Sending must not close the keyboard.
                onMouseDown={(event) => {
                  if (touch) event.preventDefault();
                }}
                disabled={!text.trim() && files.length === 0}
                className="rounded-full bg-[#2a2118] p-2 text-[#f6f1e7] disabled:opacity-35 mobile:flex mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:items-center mobile:justify-center"
              >
                <Send className="h-5 w-5" />
              </button>
            </div>
          )}
        </form>

        {dragging ? (
          <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-xl border-2 border-dashed border-[#b45309] bg-[#fff4d6]/92 text-sm font-semibold">
            Dépose tes fichiers pour {name}
          </div>
        ) : null}
      </section>

      {zoom ? (
        <div
          role="dialog"
          aria-label={zoom.name}
          onClick={() => setZoom(null)}
          className="pointer-events-auto fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-black/85 p-6 mobile:px-2 mobile:pb-[calc(env(safe-area-inset-bottom,0px)+12px)] mobile:pt-[calc(env(safe-area-inset-top,0px)+60px)]"
        >
          <button
            type="button"
            aria-label="Fermer"
            onClick={() => setZoom(null)}
            className="absolute right-[max(8px,env(safe-area-inset-right))] top-[calc(env(safe-area-inset-top,0px)+8px)] hidden h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white mobile:flex"
          >
            <X className="h-6 w-6" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom.url} alt={zoom.name} className="max-h-[85vh] max-w-full object-contain mobile:max-h-full mobile:min-h-0 mobile:w-full" />
          <div className="flex gap-4 text-sm text-white" onClick={(event) => event.stopPropagation()}>
            <a href={zoom.url.startsWith("/api/") ? `${zoom.url}?download=1` : zoom.url} download={zoom.name} className="underline mobile:flex mobile:min-h-11 mobile:items-center mobile:rounded-full mobile:bg-white/15 mobile:px-5 mobile:no-underline">
              Télécharger
            </a>
            <button type="button" autoFocus onClick={() => setZoom(null)} className="underline mobile:hidden">
              Fermer
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
