"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { BellOff, Check, Clock, ExternalLink, Mic, Pin, PinOff, Sparkles, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  inboxLane,
  REPLY_MAX_DRAFT,
  REPLY_MAX_INSTRUCTION,
  REPLY_STATUS_LABEL,
  replyBlocker,
  messageTime,
  replyIsStale,
  SNOOZE_OPTIONS,
  SOURCE_LABEL,
  waitLabel,
  type HistoryEntry,
  type InboxAction,
  type InboxItem,
  type ReplyAction,
  type SnoozeOption,
} from "@/lib/inbox";
import { loadWorld } from "@/lib/realtime";
import { speechRecognitionAvailable, startDictation } from "@/lib/speech";
import { useQgStore } from "@/lib/store";
import { dropFocus, filterReason, PersonAvatar, SNOOZE_LABEL } from "./InboxBoard";

const BUTTON =
  "flex h-9 items-center justify-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 font-medium hover:bg-[#efe6d4] disabled:cursor-not-allowed disabled:opacity-50 mobile:h-11";
const PRIMARY =
  "flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#2a2118] px-4 font-medium text-[#f6f1e7] hover:bg-[#46372a] disabled:cursor-not-allowed disabled:opacity-50 mobile:h-11";
const FIELD = "w-full rounded-lg border border-black/20 bg-white p-2 text-sm mobile:text-base";

/** Space and V are push-to-talk keys elsewhere: keys typed here stay here. */
function keepKeys(event: KeyboardEvent) {
  if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
}

/** Dictée d'une consigne, avec la reconnaissance vocale déjà utilisée au bureau. */
function DictateButton({ onText }: { onText: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  if (!speechRecognitionAvailable()) return null;
  return (
    <button
      type="button"
      aria-pressed={listening}
      className={`${BUTTON} ${listening ? "!bg-[#dc2626] !text-white" : ""}`}
      onClick={(event) => {
        dropFocus(event);
        if (listening) return stop.current?.();
        setListening(true);
        try {
          stop.current = startDictation(onText, () => setListening(false));
        } catch {
          setListening(false);
          toast.error("Micro indisponible. Autorise le micro dans le navigateur.");
        }
      }}
    >
      <Mic className="h-4 w-4" />
      <span className="text-xs">{listening ? "Arrêter" : "Dicter"}</span>
    </button>
  );
}

/** Derniers messages de la discussion, ouverts sur le plus récent. */
function History({ messages }: { messages: HistoryEntry[] }) {
  const box = useRef<HTMLOListElement>(null);
  // Compared by content: a refresh of the board must not move the reader.
  const content = JSON.stringify(messages);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [content]);
  return (
    <ol
      ref={box}
      tabIndex={0}
      aria-label="Derniers messages de la discussion"
      className="max-h-52 space-y-1.5 overflow-y-auto overflow-x-hidden rounded-lg border border-black/10 bg-black/5 p-2 mobile:max-h-44"
    >
      {messages.map((message, index) => (
        <li
          key={`${message.sentAt}-${index}`}
          className={`w-fit min-w-0 max-w-[85%] rounded-lg px-2 py-1 ${message.fromLeo ? "ml-auto bg-[#2a2118] text-[#f6f1e7]" : "bg-white"}`}
        >
          <p className="break-words text-[11px] leading-4 opacity-70 [overflow-wrap:anywhere]">
            <span className="font-semibold">{message.fromLeo ? "Toi" : message.author}</span> · {messageTime(message.sentAt)}
          </p>
          <p className="whitespace-pre-wrap break-words text-xs [overflow-wrap:anywhere]">{message.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Reply({ item, now }: { item: InboxItem; now: number }) {
  const edit = useQgStore((state) => state.replyEdits[item.id]);
  const setEdit = useQgStore((state) => state.setReplyEdit);
  const requestReply = useQgStore((state) => state.requestReply);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const locked = item.replyStatus === "validated" || item.replyStatus === "sent";
  // Once validated, only the text that will leave is shown.
  const text = locked ? (item.replyDraft ?? "") : (edit?.text ?? item.replyDraft ?? "");
  // A newer draft never replaces what Léo typed: they choose.
  const outdated = !locked && edit !== undefined && edit.baseRevision !== item.replyRevision;
  const pending = item.replyStatus === "generating" || item.replyStatus === "revising";
  const stale = replyIsStale(item, now);
  const blocked = (action: ReplyAction) => busy || outdated || replyBlocker(item, action, now) !== null;

  async function ask(action: ReplyAction) {
    // A ref: two clicks in the same frame must not both pass.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    const error = await requestReply(item.id, {
      action,
      revision: edit?.baseRevision ?? item.replyRevision,
      text,
      instruction: action === "revise" ? instruction : undefined,
    });
    if (error) toast.error(error);
    else {
      if (action === "revise") setInstruction("");
      toast.success(action === "approve" ? "Validée : envoi confié à tes agents" : "Demande transmise à Hector");
    }
    // Also after a refusal: the board may simply be behind.
    if (!useQgStore.getState().demoMode) await loadWorld();
    sending.current = false;
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <p role="status" className={`text-xs font-semibold ${item.replyStatus === "failed" ? "text-[#b91c1c]" : "text-[#1d4ed8]"}`}>
        {REPLY_STATUS_LABEL[item.replyStatus]}
        {item.replyStatus === "failed" && item.replyError ? ` : ${item.replyError}` : ""}
        {stale ? " (sans nouvelle depuis un moment, tu peux relancer)" : ""}
      </p>
      {outdated ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-[#b45309] bg-[#fde68a] p-2">
          <span className="basis-full text-xs font-semibold">Nouvelle version disponible</span>
          <button type="button" className={BUTTON} onClick={() => setEdit(item.id, null)}>
            <span className="text-xs">Charger la nouvelle version</span>
          </button>
          <button type="button" className={BUTTON} onClick={() => setEdit(item.id, { text, baseRevision: item.replyRevision })}>
            <span className="text-xs">Garder mon texte</span>
          </button>
        </div>
      ) : null}
      <label className="block">
        <span className="text-xs font-medium">Proposition de réponse</span>
        <textarea
          rows={6}
          maxLength={REPLY_MAX_DRAFT}
          readOnly={locked}
          value={text}
          placeholder={pending ? "La proposition arrive…" : "Aucune proposition. Génère-en une ou écris ta réponse ici."}
          className={`${FIELD} mt-1 read-only:bg-black/5`}
          onChange={(event) => {
            const value = event.target.value;
            const baseRevision = edit?.baseRevision ?? item.replyRevision;
            const unchanged = value === (item.replyDraft ?? "") && baseRevision === item.replyRevision;
            setEdit(item.id, unchanged ? null : { text: value, baseRevision });
          }}
        />
      </label>
      {!locked ? (
        <>
          <div className="flex flex-wrap gap-2">
            {item.replyStatus === "none" || item.replyStatus === "failed" || item.replyStatus === "generating" ? (
              <button type="button" className={BUTTON} disabled={blocked("generate")} onClick={() => void ask("generate")}>
                <Sparkles className="h-4 w-4" />
                <span className="text-xs">{item.replyStatus === "none" ? "Générer une proposition" : "Relancer la génération"}</span>
              </button>
            ) : null}
            <button type="button" className={`${PRIMARY} ml-auto`} disabled={blocked("approve") || !text.trim()} onClick={() => void ask("approve")}>
              <Check className="h-4 w-4" />
              <span className="text-xs">Valider</span>
            </button>
          </div>
          <label className="block">
            <span className="text-xs font-medium">Instructions de modification</span>
            <textarea
              rows={2}
              maxLength={REPLY_MAX_INSTRUCTION}
              value={instruction}
              placeholder="Ex. : plus court, propose plutôt jeudi"
              className={`${FIELD} mt-1`}
              onChange={(event) => setInstruction(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <DictateButton
              onText={(said) => setInstruction((value) => `${value} ${said}`.trim().slice(0, REPLY_MAX_INSTRUCTION))}
            />
            <button type="button" className={BUTTON} disabled={blocked("revise") || !instruction.trim()} onClick={() => void ask("revise")}>
              <span className="text-xs">Demander la réécriture</span>
            </button>
          </div>
        </>
      ) : null}
      <p className="text-[11px] leading-4 text-[#6b5b4b]">
        La génération, la révision et l&apos;envoi passent par tes agents (relais toutes les 5 min environ) et peuvent prendre
        quelques minutes. Le QG n&apos;envoie rien lui-même.
      </p>
    </div>
  );
}

export function InboxDetail({
  itemId,
  ids,
  now,
  onSelect,
  onClose,
}: {
  itemId: string;
  ids: string[];
  now: number;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const items = useQgStore((state) => state.inbox);
  const actOnInbox = useQgStore((state) => state.actOnInbox);
  const unsaved = useQgStore((state) => state.replyEdits[itemId]?.text);
  const item = items.find((entry) => entry.id === itemId);
  const threads = items.filter((entry) => ids.includes(entry.id));

  async function act(action: InboxAction, message: string, snooze?: SnoozeOption) {
    const ok = await actOnInbox([itemId], action, snooze);
    if (!ok) return toast.error("Action non enregistrée, réessaie.");
    toast.success(message);
    if (action === "answered" || action === "snooze" || action === "dismiss") onClose();
  }

  const lane = item ? inboxLane(item, now) : null;
  const open = lane === "waiting" || lane === "sending";

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        // Focus the sheet, not the first field: a phone would open its keyboard at once.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        onKeyDown={keepKeys}
        onKeyUp={keepKeys}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85vh] overflow-y-auto overscroll-contain border-black/10 bg-[#f6f1e7] text-[#2a2118]"
        closeClassName="text-[#6b5b4b] hover:bg-black/5 hover:text-[#2a2118] mobile:bg-black/8 mobile:text-[#2a2118]"
      >
        {!item ? (
          <>
            <DialogTitle>Cette discussion n&apos;attend plus de réponse</DialogTitle>
            {unsaved ? <textarea readOnly rows={5} value={unsaved} aria-label="Ton texte non envoyé" className={`${FIELD} mt-3`} /> : null}
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 pr-12">
              <PersonAvatar card={item} />
              <div className="min-w-0">
                <DialogTitle className="truncate">{item.personName}</DialogTitle>
                <p className="text-xs text-[#6b5b4b]">
                  {SOURCE_LABEL[item.source]} · <span className="font-semibold text-[#92400e]">{waitLabel(item.receivedAt, now)}</span>
                </p>
              </div>
            </div>
            {threads.length > 1 ? (
              <div role="group" aria-label="Discussions de cette personne" className="flex gap-1 overflow-x-auto">
                {threads.map((thread, index) => (
                  <button key={thread.id} type="button" aria-pressed={thread.id === itemId} className={`${thread.id === itemId ? PRIMARY : BUTTON} shrink-0`} onClick={() => onSelect(thread.id)}>
                    <span className="max-w-40 truncate text-xs">
                      {index + 1}. {thread.subject}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <div>
              <p className="break-words text-sm font-medium">{item.subject}</p>
              {item.contextSummary ? <p className="mt-1 whitespace-pre-wrap break-words text-xs text-[#4a3d31]">{item.contextSummary}</p> : null}
              {item.permalink ? (
                <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold underline mobile:min-h-11">
                  Voir l&apos;original <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </div>
            {item.history.length > 0 ? <History key={item.id} messages={item.history} /> : null}
            {!item.needsReply ? (
              <div className="space-y-2">
                <p className="text-xs">Sans réponse nécessaire : {filterReason(item)}</p>
                <button type="button" className={BUTTON} onClick={() => void act("restore", `${item.personName} : restauré`)}>
                  <Undo2 className="h-4 w-4" />
                  <span className="text-xs">Restaurer</span>
                </button>
              </div>
            ) : open ? (
              <>
                <Reply key={item.id} item={item} now={now} />
                <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-3">
                  <button type="button" className={BUTTON} onClick={() => void act(item.pinned ? "unpin" : "pin", item.pinned ? "Désépinglé" : "Épinglé")}>
                    {item.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                    <span className="text-xs">{item.pinned ? "Désépingler" : "Épingler"}</span>
                  </button>
                  <button type="button" className={BUTTON} onClick={() => void act("answered", `${item.personName} : marqué comme répondu`)}>
                    <Check className="h-4 w-4 text-[#15803d]" />
                    <span className="text-xs">Marqué répondu</span>
                  </button>
                  <button type="button" className={BUTTON} onClick={() => void act("dismiss", `${item.personName} : rangé dans « Sans réponse nécessaire »`)}>
                    <BellOff className="h-4 w-4" />
                    <span className="text-xs">Pas besoin de répondre</span>
                  </button>
                  <span className="flex items-center gap-1">
                    <Clock className="h-4 w-4" aria-hidden />
                    {SNOOZE_OPTIONS.map((option) => (
                      <button key={option} type="button" aria-label={`Reporter : ${SNOOZE_LABEL[option]}`} className={BUTTON} onClick={() => void act("snooze", `${item.personName} : reporté`, option)}>
                        <span className="text-xs">{SNOOZE_LABEL[option]}</span>
                      </button>
                    ))}
                  </span>
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#15803d]">{item.replyStatus === "sent" ? "Envoyée" : "Marqué répondu"}</p>
                {item.replyDraft ? <p className="whitespace-pre-wrap break-words rounded-lg bg-black/5 p-2 text-sm">{item.replyDraft}</p> : null}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
