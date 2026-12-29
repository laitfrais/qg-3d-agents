"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AgentAvatar } from "./AgentAvatar";
import { agentDisplayName, isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";

import type { ChatMessage, DisplayStatus } from "@/lib/types";

const EMPTY_MESSAGES: ChatMessage[] = [];

export function AgentDrawer() {
  const agentId = useQgStore((state) => state.selectedAgentId);
  const agent = useQgStore((state) => state.agents.find((item) => item.id === agentId));
  const live = useQgStore((state) => (agentId ? state.states[agentId] : undefined));
  const messages = useQgStore((state) => (agentId ? state.messages[agentId] ?? EMPTY_MESSAGES : EMPTY_MESSAGES));
  const selectAgent = useQgStore((state) => state.selectAgent);
  const sendLocalChat = useQgStore((state) => state.sendLocalChat);
  const demoMode = useQgStore((state) => state.demoMode);
  const staleHours = useQgStore((state) => state.staleHours);
  const [draft, setDraft] = useState("");
  const [viewer, setViewer] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const status: DisplayStatus = useMemo(() => {
    if (!live) return "waiting_work";
    const value = effectiveLiveStatus(live.status, live.observedAt);
    return value === "error" ? "error" : value;
  }, [live]);

  if (!agent || !agentId) return null;

  async function send() {
    const text = draft.trim();
    if (!text || !agentId) return;
    setSending(true);
    setDraft("");
    if (demoMode) {
      sendLocalChat(agentId, text);
      setSending(false);
      return;
    }
    const optimistic = {
      id: `local-${Date.now()}`,
      agentId,
      role: "user" as const,
      content: text,
      source: "qg3d",
      attachments: [],
      createdAt: new Date().toISOString(),
    };
    useQgStore.getState().ingestMessage(optimistic, true);
    useQgStore.getState().setAgentStatus(agentId, "working", "Traite ton message.");
    try {
      await fetch("/api/chat/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ agentId, content: text }),
      });
    } catch {
      // The optimistic local thread already shows the message.
    }
    setSending(false);
  }

  return (
    <aside className="pointer-events-auto absolute bottom-3 right-3 top-32 z-30 flex w-[min(420px,calc(100%-1.5rem))] flex-col rounded-xl border border-[#2a3a55] bg-[#121a2b] shadow-xl">
      <header className="flex items-start justify-between gap-3 border-b border-[#2a3a55] px-4 py-3">
        <div className="flex items-start gap-3">
          <AgentAvatar agent={agent} size={40} />
          <div>
            <h2 className="text-base font-semibold">{agentDisplayName(agent)}</h2>
            <p className="text-xs text-[#93a4bd]">{agent.roleLabel}</p>
            <p className="mt-1 text-sm" style={{ color: STATUS_COLOR[status] }}>
              {STATUS_LABEL[status]}
              {!demoMode && isStale(live?.observedAt, staleHours) ? " · Silencieux" : ""}
            </p>
          </div>
        </div>
        <button className="text-sm text-[#93a4bd]" onClick={() => selectAgent(null)}>
          Fermer
        </button>
      </header>
      <div className="border-b border-[#2a3a55] px-4 py-2 text-sm text-[#c5d2e6]">
        <p>{live?.summary || "Aucun résumé."}</p>
        {live?.link ? (
          <a className="mt-1 block truncate text-xs text-[#5b8cff]" href={live.link} target="_blank" rel="noreferrer">
            {live.link}
          </a>
        ) : null}
      </div>
      <div className="qg-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 ? (
          <p className="text-sm text-[#93a4bd]">Aucun message pour le moment.</p>
        ) : (
          messages.map((message) => (
            <div
              key={message.id}
              className={`rounded-lg px-3 py-2 text-sm ${
                message.role === "user" ? "ml-8 bg-[#1d3358]" : "mr-8 bg-[#182338]"
              }`}
            >
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              {message.attachments.map((file) => (
                <button key={file.url} className="mt-2 block" onClick={() => setViewer(file.url)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={file.url} alt={file.name} className="max-h-32 rounded" />
                </button>
              ))}
            </div>
          ))
        )}
      </div>
      <form
        className="flex gap-2 border-t border-[#2a3a55] p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          value={draft}
          maxLength={4000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Écrire à cet agent…"
          className="h-16 flex-1 resize-none rounded-lg border border-[#2a3a55] bg-[#0b1220] px-3 py-2 text-sm outline-none"
        />
        <button
          type="submit"
          disabled={sending || draft.trim().length === 0}
          className="rounded-lg bg-[#5b8cff] px-3 text-sm font-medium text-white disabled:opacity-40"
        >
          Envoyer
        </button>
      </form>
      {viewer ? (
        <button
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setViewer(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewer} alt="" className="max-h-[90vh] max-w-[90vw]" />
        </button>
      ) : null}
    </aside>
  );
}
