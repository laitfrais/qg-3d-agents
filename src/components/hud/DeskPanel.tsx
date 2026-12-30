"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Mic, RotateCcw, Volume2 } from "lucide-react";
import { briefStatus, isAsking, questionAnnouncement, stateMessageId, validationMessageId, validationText } from "@/lib/announce";
import { agentDisplayName } from "@/lib/display";
import { GROK_BOT_ID } from "@/lib/ids";
import { speakerAgentId, waitingAgentIds } from "@/lib/office-sim";
import { announce, speakFrench, speechRecognitionAvailable, startDictation, stopSpeech } from "@/lib/speech";
import { useQgStore } from "@/lib/store";
import { AgentAvatar } from "./AgentAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export function DeskPanel() {
  const panel = useQgStore((state) => state.deskPanel);
  const openDesk = useQgStore((state) => state.openDesk);
  const tab = panel ?? "reply";

  return (
    <Sheet open={panel !== null} onOpenChange={(open) => !open && openDesk(null)}>
      <SheetContent>
        <div className="border-b border-white/10 px-4 py-3 pr-10 mobile:flex mobile:min-h-14 mobile:items-center mobile:pr-16 tight:mobile:py-1">
          <SheetTitle>
            {tab === "reply" ? "File du bureau" : tab === "validations" ? "Dossiers à valider" : "Grok Bot"}
          </SheetTitle>
        </div>
        <Tabs value={tab} onValueChange={(value) => openDesk(value as "reply" | "validations" | "grok")} className="min-h-0 flex-1">
          <div className="px-4 pt-3 mobile:pt-2 kb:mobile:hidden">
            <TabsList className="mobile:flex">
              <TabsTrigger value="reply" className="mobile:flex-1">File</TabsTrigger>
              <TabsTrigger value="validations" className="mobile:flex-1">Dossiers</TabsTrigger>
              <TabsTrigger value="grok" className="mobile:flex-1">Grok Bot</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="reply" className="min-h-0 flex-1">
            <ReplyBox />
          </TabsContent>
          <TabsContent value="validations" className="min-h-0 flex-1">
            <ValidationList />
          </TabsContent>
          <TabsContent value="grok" className="min-h-0 flex-1">
            <GrokChat />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}

function ReplyBox() {
  const agents = useQgStore((state) => state.agents);
  const states = useQgStore((state) => state.states);
  const leoMessages = useQgStore((state) => state.leoMessages);
  const answerSpeaker = useQgStore((state) => state.answerSpeaker);
  const openDesk = useQgStore((state) => state.openDesk);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [tick, setTick] = useState(0);
  const speakerId = speakerAgentId();
  const speaker = agents.find((agent) => agent.id === speakerId);
  const live = speakerId ? states[speakerId] : undefined;
  const question = live?.question || live?.summary || "";
  const queue = waitingAgentIds();
  const validations = useQgStore((state) => state.validations);
  const files = validations.filter((item) => item.agentId === speakerId && item.status === "pending");
  // Waiting at the desk for a file only: the announcement is about that file.
  const fileOnly = !(live && isAsking(live)) && files.length > 0;
  const announcement = fileOnly
    ? questionAnnouncement(files[0].title, files[0].summary)
    : live && isAsking(live)
      ? questionAnnouncement(question, live.summary)
      : briefStatus(question);
  const full = fileOnly ? [question, ...files.map(validationText)].filter(Boolean).join("\n") : question;
  const announcedId = speaker?.id;
  // The message itself, so that VoiceReplies and this panel never both say it.
  const messageId = fileOnly ? validationMessageId(files[0]) : live ? stateMessageId(live) : "";

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 600);
    return () => window.clearInterval(timer);
  }, []);
  void tick;

  useEffect(() => {
    if (!announcedId || !announcement || !messageId) return;
    return announce(announcement, announcedId, [messageId]);
  }, [announcement, announcedId, messageId]);
  // Closing the panel silences it, « Réécouter » included.
  useEffect(() => () => stopSpeech(), []);

  const last = useMemo(() => [...leoMessages].reverse().find((item) => item.kind === "answer"), [leoMessages]);

  if (!speaker) {
    return <p className="px-4 py-3 text-sm text-[#93a4bd]">Personne n&apos;est devant le bureau.</p>;
  }

  async function reply(action: "approve" | "reject" | "answer", body: string) {
    if (!(await answerSpeaker(action, body))) {
      toast.error("Envoi impossible, réessaie.");
      return;
    }
    toast.success(action === "approve" ? "Validation envoyée" : action === "reject" ? "Refus envoyé" : "Réponse envoyée");
    setDraft("");
  }

  return (
    <div className="flex h-full flex-col gap-3 px-4 py-3 text-sm mobile:overflow-y-auto mobile:overscroll-contain mobile:pb-[calc(var(--qg-safe-b)+12px)] tight:mobile:gap-2">
      <div className="flex items-start gap-3 kb:mobile:hidden">
        <AgentAvatar agent={speaker} size={48} />
        <div>
          <div className="font-medium">{agentDisplayName(speaker)} pose sa question</div>
          <p className="mt-1 text-xs text-[#93a4bd]">
            {queue.length} agent{queue.length > 1 ? "s" : ""} dans la file
          </p>
        </div>
      </div>
      <p className="rounded-xl bg-white/6 px-3 py-2 text-[#fff4d6] mobile:shrink-0 kb:mobile:max-h-20 kb:mobile:overflow-y-auto">{question}</p>
      <Button size="sm" variant="outline" className="self-start mobile:shrink-0 mobile:self-stretch kb:mobile:hidden" onClick={() => speakFrench(full, speaker.id)}>
        <RotateCcw className="h-3.5 w-3.5" />
        Réécouter
      </Button>
      <Textarea
        value={draft}
        maxLength={4000}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="Répondre, ou dicter…"
        className="h-24 mobile:shrink-0 tight:mobile:h-16"
      />
      {speechRecognitionAvailable() ? (
        <Button
          size="sm"
          variant="outline"
          className="self-start mobile:shrink-0 mobile:self-stretch kb:mobile:hidden"
          onClick={() => {
            setListening(true);
            startDictation(
              (text) => setDraft((current) => (current ? `${current} ${text}` : text)),
              () => setListening(false),
            );
          }}
        >
          <Mic className="h-3.5 w-3.5" />
          {listening ? "Dictée en cours…" : "Dictée vocale"}
        </Button>
      ) : null}
      {files.length > 0 ? (
        <Button size="sm" variant="outline" className="self-start mobile:shrink-0 mobile:self-stretch" onClick={() => openDesk("validations")}>
          Dossier à décider : ouvrir
        </Button>
      ) : null}
      <div className="flex flex-wrap gap-2 mobile:mt-auto mobile:grid mobile:shrink-0 mobile:grid-cols-3">
        {/* A reply never decides a file: that is done in « Dossiers ». */}
        {fileOnly ? null : (
          <>
            <Button size="sm" variant="success" onClick={() => void reply("approve", draft || "Validé.")}>
              Valider
            </Button>
            <Button size="sm" variant="danger" onClick={() => void reply("reject", draft || "Refusé.")}>
              Refuser
            </Button>
          </>
        )}
        <Button size="sm" disabled={draft.trim().length === 0} onClick={() => void reply("answer", draft)}>
          Répondre
        </Button>
      </div>
      {last ? (
        <p className="text-xs text-[#93a4bd]">
          {last.deliveredAt ? "transmis" : "envoyé"} · {last.body}
        </p>
      ) : null}
    </div>
  );
}

function ValidationList() {
  const validations = useQgStore((state) => state.validations);
  const agents = useQgStore((state) => state.agents);
  const decideValidation = useQgStore((state) => state.decideValidation);
  const [openId, setOpenId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const pending = validations.filter((item) => item.status === "pending");

  async function decide(id: string, status: "approved" | "rejected" | "changes_requested") {
    if (!(await decideValidation(id, status, comment))) {
      toast.error("Décision non enregistrée, réessaie.");
      return;
    }
    toast.success(
      status === "approved" ? "Dossier validé" : status === "rejected" ? "Dossier refusé" : "Modification demandée",
    );
    setComment("");
    setOpenId(null);
  }

  return (
    <ScrollArea className="h-[calc(78vh-9rem)] mobile:h-full mobile:[&>div>div]:!block">
      <div className="space-y-2 px-4 py-3 text-sm mobile:pb-[calc(var(--qg-safe-b)+12px)]">
        {pending.length === 0 ? <p className="text-[#93a4bd]">Aucun dossier en attente.</p> : null}
        {pending.map((item) => {
          const agent = agents.find((entry) => entry.id === item.agentId);
          const open = openId === item.id;
          return (
            <div key={item.id} className="rounded-xl bg-white/6 p-3">
              <button className="w-full text-left mobile:min-h-11" onClick={() => setOpenId(open ? null : item.id)}>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium">{item.title}</div>
                  <Badge variant="warn">{item.kind}</Badge>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-[#93a4bd]">
                  {agent ? <AgentAvatar agent={agent} size={18} /> : null}
                  {agent ? agentDisplayName(agent) : "Agent"}
                </div>
              </button>
              {open ? (
                <div className="mt-2 space-y-2">
                  <p className="break-words">{item.summary}</p>
                  <Button size="sm" variant="outline" className="mobile:min-h-11 mobile:w-full" onClick={() => speakFrench(validationText(item), item.agentId)}>
                    <Volume2 className="h-3.5 w-3.5" />
                    Écouter
                  </Button>
                  {item.link ? (
                    <a className="block truncate text-xs text-[#818cf8] mobile:min-h-11 mobile:whitespace-normal mobile:break-all mobile:py-3.5" href={item.link} target="_blank" rel="noreferrer">
                      {item.link}
                    </a>
                  ) : null}
                  <Textarea
                    value={comment}
                    maxLength={500}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder="Commentaire pour une modification"
                    className="h-16 text-xs"
                  />
                  <div className="flex flex-wrap gap-2 mobile:sticky mobile:bottom-0 mobile:grid mobile:grid-cols-2 mobile:bg-[#272d39] mobile:py-2 tight:mobile:static">
                    <Button size="sm" variant="success" onClick={() => void decide(item.id, "approved")}>
                      Valider
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void decide(item.id, "rejected")}>
                      Refuser
                    </Button>
                    <Button size="sm" className="mobile:col-span-2" onClick={() => void decide(item.id, "changes_requested")}>
                      Demander une modif
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </ScrollArea>
  );
}

function GrokChat() {
  const leoMessages = useQgStore((state) => state.leoMessages);
  const messages = useMemo(() => leoMessages.filter((item) => item.target === "grok-bot"), [leoMessages]);
  const sendGrokChat = useQgStore((state) => state.sendGrokChat);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const openDesk = useQgStore((state) => state.openDesk);
  const selectAgent = useQgStore((state) => state.selectAgent);

  return (
    <div className="flex h-[calc(78vh-9rem)] flex-col mobile:h-full">
      <Button
        size="sm"
        variant="outline"
        className="mx-4 mt-2 self-start mobile:shrink-0 mobile:self-stretch kb:mobile:hidden"
        onClick={() => {
          openDesk(null);
          selectAgent(GROK_BOT_ID);
        }}
      >
        Ouvrir la conversation
      </Button>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 px-4 py-3 text-sm">
          {messages.length === 0 ? <p className="text-[#93a4bd]">Écrire ou dicter un message à Grok Bot.</p> : null}
          {messages.map((message) => (
            <div
              key={message.id}
              className={`rounded-xl px-3 py-2 ${message.kind === "grok_reply" ? "mr-6 bg-white/6" : "ml-6 bg-[#7c3aed]/25"}`}
            >
              <p>{message.body}</p>
              {message.kind === "chat" ? (
                <p className="mt-1 text-[11px] text-[#93a4bd]">{message.deliveredAt ? "transmis" : "envoyé"}</p>
              ) : null}
            </div>
          ))}
        </div>
      </ScrollArea>
      <form
        className="flex flex-col gap-2 border-t border-white/10 p-3 mobile:pb-[calc(var(--qg-safe-b)+12px)]"
        onSubmit={(event) => {
          event.preventDefault();
          void sendGrokChat(draft).then(() => toast.success("Message envoyé à Grok Bot"));
          setDraft("");
        }}
      >
        <Textarea
          value={draft}
          maxLength={4000}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Message pour Grok Bot…"
          className="h-16 mobile:shrink-0"
        />
        <div className="flex gap-2">
          {speechRecognitionAvailable() ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setListening(true);
                startDictation(
                  (text) => setDraft((current) => (current ? `${current} ${text}` : text)),
                  () => setListening(false),
                );
              }}
            >
              <Mic className="h-3.5 w-3.5" />
              {listening ? "Dictée…" : "Dicter"}
            </Button>
          ) : null}
          <Button type="submit" size="sm" className="mobile:flex-1" disabled={draft.trim().length === 0}>
            Envoyer
          </Button>
        </div>
      </form>
    </div>
  );
}
