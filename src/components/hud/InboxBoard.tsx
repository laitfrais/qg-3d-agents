"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { Check, Clock, ExternalLink, Mail, MessageCircle, Pin, PinOff, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { agentInitials } from "@/lib/display";
import {
  inboxCards,
  SNOOZE_OPTIONS,
  SOURCE_LABEL,
  waitLabel,
  type InboxCard,
  type InboxSource,
  type SnoozeOption,
} from "@/lib/inbox";
import { loadWorld } from "@/lib/realtime";
import { useQgStore } from "@/lib/store";

const SNOOZE_LABEL: Record<SnoozeOption, string> = { "2h": "2 h", evening: "Ce soir", tomorrow: "Demain" };
const AVATAR_COLORS = ["#7c3aed", "#0f766e", "#b45309", "#be185d", "#1d4ed8", "#4d7c0f"];

/** Re-renders periodically, so snoozed people come back and wait times stay right. */
export function useInboxCards(): { cards: InboxCard[]; now: number; loaded: boolean } {
  const items = useQgStore((state) => state.inbox);
  // Until the first snapshot, the store only holds demo data: show nothing.
  const loaded = useQgStore((state) => state.voiceWorldPrimed);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  // A fresh action snoozes relative to the real time, which may be ahead of the last tick.
  return { cards: loaded ? inboxCards(items, now) : [], now, loaded };
}

/** Mouse clicks must not keep the focus: Space is the push-to-talk key. */
function dropFocus(event: MouseEvent<HTMLElement>) {
  if (event.detail > 0) event.currentTarget.blur();
}

function SourceBadge({ source }: { source: InboxSource }) {
  const color = { slack: "#4a154b", discord: "#5865f2", whatsapp: "#128c4a", autre: "#57534e" }[source];
  return (
    <span
      role="img"
      aria-label={SOURCE_LABEL[source]}
      title={SOURCE_LABEL[source]}
      className="absolute -bottom-1 -right-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[#fbf8f1] text-white"
      style={{ background: color }}
    >
      {source === "slack" ? (
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M4.5 1.5 3.5 10.5M8.5 1.5 7.5 10.5M1.8 4.2h9M1.2 7.8h9" />
        </svg>
      ) : source === "discord" ? (
        <svg viewBox="0 0 16 12" className="h-2.5 w-3" fill="currentColor">
          <path d="M5.2.6 6 1.7a9 9 0 0 1 4 0l.8-1.1c1.2.2 2.2.6 3 1.2 1.4 2.3 1.9 4.9 1.7 7.600-1 .9-2.300 1.6-3.700 2l-.8-1.300 1.100-.6-.3-.3c-2.400 1.100-5.200 1.100-7.600 0l-.3.3 1.100.6-.8 1.300c-1.400-.4-2.700-1.100-3.700-2C.3 6.700.8 4.100 2.200 1.800c.8-.6 1.800-1 3-1.200ZM5.500 5a1.200 1.300 0 1 0 0 2.600 1.200 1.300 0 0 0 0-2.600Zm5 0a1.200 1.300 0 1 0 0 2.600 1.200 1.300 0 0 0 0-2.600Z" />
        </svg>
      ) : source === "whatsapp" ? (
        <MessageCircle className="h-2.5 w-2.5" />
      ) : (
        <Mail className="h-2.5 w-2.5" />
      )}
    </span>
  );
}

function PersonAvatar({ card }: { card: InboxCard }) {
  const hash = [...card.personName].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <span className="relative shrink-0">
      <AvatarPrimitive.Root className="flex h-10 w-10 overflow-hidden rounded-full">
        {card.avatarUrl ? (
          <AvatarPrimitive.Image src={card.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : null}
        <AvatarPrimitive.Fallback
          className="flex h-full w-full items-center justify-center text-xs font-semibold text-white"
          style={{ background: AVATAR_COLORS[hash % AVATAR_COLORS.length] }}
        >
          {agentInitials(card.personName)}
        </AvatarPrimitive.Fallback>
      </AvatarPrimitive.Root>
      <SourceBadge source={card.source} />
    </span>
  );
}

function IconAction({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
            active ? "border-[#b45309] bg-[#fde68a] text-[#7c2d12]" : "border-black/10 bg-white text-[#3f342a] hover:bg-[#efe6d4]"
          }`}
          onClick={(event) => {
            dropFocus(event);
            onClick();
          }}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function Row({ card, now }: { card: InboxCard; now: number }) {
  const actOnInbox = useQgStore((state) => state.actOnInbox);
  const [snoozing, setSnoozing] = useState(false);
  const name = card.personName;

  async function act(action: "pin" | "unpin" | "snooze" | "answered", snooze?: SnoozeOption) {
    const ok = await actOnInbox(card.ids, action, snooze);
    if (!ok) toast.error("Action non enregistrée, réessaie.");
    else if (action === "answered") toast.success(`${name} : marqué comme répondu`);
    else if (action === "snooze" && snooze) toast.success(`${name} : reporté (${SNOOZE_LABEL[snooze].toLowerCase()})`);
  }

  return (
    <li
      data-inbox-row
      className={`rounded-xl border px-2 py-1.5 ${card.pinned ? "border-[#d6a23e] bg-[#fff4d6]" : "border-black/10 bg-[#fbf8f1]"}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !snoozing) return;
        event.stopPropagation();
        setSnoozing(false);
      }}
    >
      <div className="flex items-center gap-2.5">
        <PersonAvatar card={card} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1 truncate text-[15px] font-semibold leading-5" title={name}>
              {name}
              {card.ids.length > 1 ? <span className="ml-1 text-[11px] font-normal text-[#7a6651]">+{card.ids.length - 1}</span> : null}
            </div>
            {card.permalink ? (
              <a
                href={card.permalink}
                target="_blank"
                rel="noopener noreferrer"
                title={`Ouvrir le message sur ${SOURCE_LABEL[card.source]}`}
                className="flex h-8 items-center gap-1 rounded-lg bg-[#2a2118] px-3 text-[13px] font-medium text-[#f6f1e7] hover:bg-[#46372a]"
                onClick={dropFocus}
              >
                Voir <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
            <IconAction label={card.pinned ? "Désépingler" : "Épingler"} active={card.pinned} onClick={() => void act(card.pinned ? "unpin" : "pin")}>
              {card.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
            </IconAction>
            <IconAction label="Plus tard" active={snoozing} onClick={() => setSnoozing((open) => !open)}>
              <Clock className="h-4 w-4" />
            </IconAction>
            <IconAction label="Répondu" onClick={() => void act("answered")}>
              <Check className="h-5 w-5 text-[#15803d]" />
            </IconAction>
          </div>
          {snoozing ? (
            // In the row itself: a floating menu would be clipped by the scrolling list.
            <div role="menu" aria-label={`Reporter ${name}`} className="flex items-center gap-1">
              <span className="text-[11px] text-[#7a6651]">Plus tard :</span>
              {SNOOZE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitem"
                  className="h-6 rounded-md border border-black/15 bg-white px-2.5 text-xs font-medium hover:bg-[#2a2118] hover:text-white"
                  onClick={(event) => {
                    dropFocus(event);
                    setSnoozing(false);
                    void act("snooze", option);
                  }}
                >
                  {/* globals.css sets `font: inherit` on buttons: size the text itself. */}
                  <span className="block text-xs">{SNOOZE_LABEL[option]}</span>
                </button>
              ))}
              <button type="button" aria-label="Fermer" className="ml-auto h-5 w-5 rounded-md hover:bg-black/5" onClick={() => setSnoozing(false)}>
                <X className="mx-auto h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="truncate text-[13px] leading-5" title={card.subject}>
              <span className="text-xs font-semibold text-[#92400e]">{waitLabel(card.receivedAt, now)}</span> · {card.subject}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export function InboxBoard({ onClose }: { onClose?: () => void }) {
  const { cards, now, loaded } = useInboxCards();
  const demo = useQgStore((state) => state.demoMode);
  const refreshInbox = useQgStore((state) => state.refreshInbox);
  const [busy, setBusy] = useState(false);
  if (!loaded) return null;

  async function refresh() {
    setBusy(true);
    const ok = await refreshInbox();
    if (ok) {
      toast.success("Actualisation demandée à Hector");
      await loadWorld();
    } else {
      toast.error("Actualisation impossible pour le moment.");
    }
    // Short lock, so repeated clicks do not stack instructions for Hector.
    window.setTimeout(() => setBusy(false), 4000);
  }

  return (
    <section
      aria-label="Ils attendent ta réponse"
      data-label-avoid
      // Short enough to stay above the desk monitor; the list scrolls past that.
      className="pointer-events-auto absolute right-3 top-14 max-[1279px]:top-[100px] flex max-h-[max(220px,calc(41vh-56px))] w-[408px] flex-col rounded-2xl border border-white/50 bg-[#f1eadc]/96 p-1.5 text-[#2a2118] shadow-lg backdrop-blur-md"
    >
      <header className="flex items-center gap-1.5 px-1 pb-1">
        <h2 className="whitespace-nowrap text-sm font-semibold">Ils attendent ta réponse</h2>
        <span className="rounded-full bg-[#2a2118] px-1.5 text-[11px] font-semibold text-[#f6f1e7]">{cards.length}</span>
        {demo ? <span className="rounded-full border border-[#d97706]/60 px-1.5 text-[10px] text-[#92400e]">démo</span> : null}
        <button
          type="button"
          disabled={busy}
          className="ml-auto flex h-6 items-center gap-1 rounded-lg border border-black/15 bg-white px-2 text-[11px] font-medium hover:bg-[#efe6d4] disabled:opacity-60"
          onClick={(event) => {
            dropFocus(event);
            void refresh();
          }}
        >
          <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
          <span className="text-[11px]">Actualiser</span>
        </button>
        {onClose ? (
          <button type="button" aria-label="Fermer la liste" className="h-6 w-6 rounded-lg hover:bg-black/5" onClick={onClose}>
            <X className="mx-auto h-3.5 w-3.5" />
          </button>
        ) : null}
      </header>
      {cards.length === 0 ? (
        <p className="px-2 py-4 text-center text-xs text-[#6b5b4b]">Personne n&apos;attend ta réponse</p>
      ) : (
        <ul className="min-h-0 space-y-[3px] overflow-y-auto overscroll-contain pr-0.5">
          {cards.map((card) => (
            <Row key={card.id} card={card} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}
