"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AgentAvatar } from "./AgentAvatar";
import { agentDisplayName, isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { ChatMessage, DisplayStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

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
    <>
      <Sheet open onOpenChange={(open) => !open && selectAgent(null)}>
        <SheetContent>
          <header className="flex items-start gap-3 border-b border-white/10 px-4 py-3 pr-10">
            <AgentAvatar agent={agent} size={72} />
            <div>
              <SheetTitle>{agentDisplayName(agent)}</SheetTitle>
              <p className="text-xs text-[#93a4bd]">{agent.roleLabel}</p>
              <p className="mt-1 text-sm" style={{ color: STATUS_COLOR[status] }}>
                {STATUS_LABEL[status]}
                {!demoMode && isStale(live?.observedAt, staleHours) ? " · Silencieux" : ""}
              </p>
            </div>
          </header>
          <div className="border-b border-white/10 px-4 py-2 text-sm text-[#c5d2e6]">
            <p>{live?.summary || "Aucun résumé."}</p>
            {live?.link ? (
              <a className="mt-1 block truncate text-xs text-[#818cf8]" href={live.link} target="_blank" rel="noreferrer">
                {live.link}
              </a>
            ) : null}
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-3 px-4 py-3">
              {messages.length === 0 ? (
                <p className="text-sm text-[#93a4bd]">Aucun message pour le moment.</p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`rounded-xl px-3 py-2 text-sm ${
                      message.role === "user" ? "ml-8 bg-[#7c3aed]/25" : "mr-8 bg-white/6"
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
          </ScrollArea>
          <form
            className="flex gap-2 border-t border-white/10 p-3"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <Textarea
              value={draft}
              maxLength={4000}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Écrire à cet agent…"
              className="h-16 flex-1"
            />
            <Button type="submit" disabled={sending || draft.trim().length === 0}>
              Envoyer
            </Button>
          </form>
        </SheetContent>
      </Sheet>
      <Dialog open={viewer !== null} onOpenChange={(open) => !open && setViewer(null)}>
        <DialogContent className="max-w-3xl bg-black/80">
          <DialogTitle className="sr-only">Pièce jointe</DialogTitle>
          {viewer ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={viewer} alt="" className="max-h-[80vh] w-full object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
