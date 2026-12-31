"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import {
  BellOff,
  Check,
  ChevronRight,
  Clock,
  Ellipsis,
  ExternalLink,
  Mail,
  MessageCircle,
  MessageSquareText,
  Phone,
  Pin,
  PinOff,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { agentInitials } from "@/lib/display";
import {
  filteredItems,
  INBOX_FILTERS,
  inboxCards,
  matchesInboxFilter,
  REPLY_STATUS_LABEL,
  sendingItems,
  sentItems,
  SNOOZE_OPTIONS,
  SOURCE_LABEL,
  waitLabel,
  type InboxCard,
  type InboxFilter,
  type InboxItem,
  type InboxSource,
  type SnoozeOption,
} from "@/lib/inbox";
import { loadWorld } from "@/lib/realtime";
import { useQgStore } from "@/lib/store";
import { InboxDetail } from "./InboxDetail";

export const SNOOZE_LABEL: Record<SnoozeOption, string> = { "2h": "2 h", evening: "Ce soir", tomorrow: "Demain" };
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
export function dropFocus(event: MouseEvent<HTMLElement>) {
  if (event.detail > 0) event.currentTarget.blur();
}

/** Brand marks are inline SVG; the Discord one takes the current text colour. */
function SourceIcon({ source, className }: { source: InboxSource; className: string }) {
  if (source === "slack") {
    return (
      <svg viewBox="0 0 122.8 122.8" className={className} aria-hidden>
        <path fill="#e01e5a" d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9z" />
        <path fill="#36c5f0" d="M45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9z" />
        <path fill="#2eb67d" d="M97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9z" />
        <path fill="#ecb22e" d="M77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9z" />
      </svg>
    );
  }
  if (source === "discord") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
        <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
      </svg>
    );
  }
  const Icon = source === "mail" ? Mail : source === "whatsapp" ? MessageCircle : source === "sms" ? MessageSquareText : Ellipsis;
  return <Icon className={className} aria-hidden />;
}

const BADGE_STYLE: Record<InboxSource, string> = {
  slack: "bg-white",
  discord: "bg-[#5865f2] text-white",
  mail: "bg-[#c2410c] text-white",
  whatsapp: "bg-[#128c4a] text-white",
  sms: "bg-[#0369a1] text-white",
  autre: "bg-[#57534e] text-white",
};

function SourceBadge({ source }: { source: InboxSource }) {
  return (
    <span
      role="img"
      aria-label={SOURCE_LABEL[source]}
      title={SOURCE_LABEL[source]}
      className={`absolute -bottom-1 -right-1 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-[#fbf8f1] ${BADGE_STYLE[source]}`}
    >
      <SourceIcon source={source} className="h-2.5 w-2.5" />
    </span>
  );
}

const FILTER_COLOR: Record<InboxFilter, string> = {
  slack: "",
  discord: "text-[#5865f2]",
  mail: "text-[#c2410c]",
  phone: "text-[#2a2118]",
};

function SourceFilters({ cards, filter, onChange }: { cards: InboxCard[]; filter: InboxFilter | null; onChange: (filter: InboxFilter | null) => void }) {
  const style = (active: boolean) =>
    `flex h-7 items-center justify-center gap-1.5 rounded-lg border mobile:h-11 ${
      active ? "border-[#2a2118] bg-[#2a2118] text-[#f6f1e7]" : "border-black/10 bg-white hover:bg-[#efe6d4]"
    }`;
  return (
    <div role="group" aria-label="Filtrer par source" className="flex gap-1 pb-1">
      {INBOX_FILTERS.map(({ id, label }) => {
        const count = cards.filter((card) => matchesInboxFilter(card.source, id)).length;
        const active = filter === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={`${label} : ${count} en attente`}
            aria-pressed={active}
            title={label}
            className={`flex-1 ${style(active)}`}
            onClick={(event) => {
              dropFocus(event);
              onChange(active ? null : id);
            }}
          >
            {/* The white chip keeps the brand colours readable on the dark active button. */}
            <span className={`flex h-5 w-5 items-center justify-center rounded-md bg-white ${FILTER_COLOR[id]}`}>
              {id === "phone" ? <Phone className="h-3.5 w-3.5" aria-hidden /> : <SourceIcon source={id} className="h-3.5 w-3.5" />}
            </span>
            <span className="text-xs font-semibold tabular-nums mobile:text-sm">{count}</span>
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={filter === null}
        className={`px-3 ${style(filter === null)}`}
        onClick={(event) => {
          dropFocus(event);
          onChange(null);
        }}
      >
        <span className="text-xs font-medium">Tous</span>
      </button>
    </div>
  );
}

export function PersonAvatar({ card }: { card: InboxItem }) {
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
          className={`flex h-8 w-8 items-center justify-center rounded-lg border mobile:h-11 mobile:w-11 ${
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

function Row({ card, now, onOpen }: { card: InboxCard; now: number; onOpen: () => void }) {
  const items = useQgStore((state) => state.inbox);
  // A person may have several threads: show the first one that has something to tell.
  const replyStatus = items.find((item) => card.ids.includes(item.id) && item.replyStatus !== "none")?.replyStatus;
  const actOnInbox = useQgStore((state) => state.actOnInbox);
  const [snoozing, setSnoozing] = useState(false);
  const name = card.personName;

  async function act(action: "pin" | "unpin" | "snooze" | "answered" | "dismiss", snooze?: SnoozeOption) {
    const ok = await actOnInbox(card.ids, action, snooze);
    if (!ok) toast.error("Action non enregistrée, réessaie.");
    else if (action === "answered") toast.success(`${name} : marqué comme répondu`);
    else if (action === "dismiss") toast.success(`${name} : rangé dans « Sans réponse nécessaire »`);
    else if (action === "snooze" && snooze) toast.success(`${name} : reporté (${SNOOZE_LABEL[snooze].toLowerCase()})`);
  }

  return (
    <li
      data-inbox-row
      onClick={(event) => {
        // The whole card opens the discussion, except its own buttons and links.
        if (!(event.target as HTMLElement).closest("a, button, [role=menu]")) onOpen();
      }}
      className={`cursor-pointer rounded-xl border px-2 py-1.5 ${card.pinned ? "border-[#d6a23e] bg-[#fff4d6]" : "border-black/10 bg-[#fbf8f1]"}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !snoozing) return;
        event.stopPropagation();
        setSnoozing(false);
      }}
    >
      <div className="flex items-center gap-2.5">
        <PersonAvatar card={card} />
        <div className="min-w-0 flex-1 mobile:flex mobile:flex-col mobile:gap-1">
          <div className="flex items-center gap-1 mobile:contents">
            <div className="min-w-0 flex-1 truncate mobile:flex-none text-[15px] font-semibold leading-5" title={name}>
              {name}
              {card.ids.length > 1 ? <span className="ml-1 text-[11px] font-normal text-[#7a6651]">+{card.ids.length - 1}</span> : null}
            </div>
            <div className="contents mobile:order-last mobile:flex mobile:items-center mobile:justify-end mobile:gap-1">
            {card.permalink ? (
              <a
                href={card.permalink}
                target="_blank"
                rel="noopener noreferrer"
                title={card.source === "mail" ? "Ouvrir le mail" : `Ouvrir le message sur ${SOURCE_LABEL[card.source]}`}
                className="flex h-8 items-center gap-1 rounded-lg bg-[#2a2118] px-3 text-[13px] font-medium text-[#f6f1e7] hover:bg-[#46372a] mobile:mr-auto mobile:h-11 mobile:px-4"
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
            <IconAction label="Pas besoin de répondre" onClick={() => void act("dismiss")}>
              <BellOff className="h-4 w-4" />
            </IconAction>
            <IconAction label="Répondu" onClick={() => void act("answered")}>
              <Check className="h-5 w-5 text-[#15803d]" />
            </IconAction>
            </div>
          </div>
          {snoozing ? (
            // In the row itself: a floating menu would be clipped by the scrolling list.
            <div role="menu" aria-label={`Reporter ${name}`} className="flex items-center gap-1 mobile:flex-wrap">
              <span className="text-[11px] text-[#7a6651]">Plus tard :</span>
              {SNOOZE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitem"
                  className="h-6 rounded-md border border-black/15 bg-white px-2.5 text-xs font-medium hover:bg-[#2a2118] hover:text-white mobile:h-11 mobile:min-w-11 mobile:px-3"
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
              <button type="button" aria-label="Fermer" className="ml-auto h-5 w-5 rounded-md hover:bg-black/5 mobile:h-11 mobile:w-11" onClick={() => setSnoozing(false)}>
                <X className="mx-auto h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label={`Ouvrir la discussion avec ${name} : ${card.subject}`}
              className="block w-full min-w-0 cursor-pointer truncate text-left mobile:line-clamp-2 mobile:min-h-11 mobile:whitespace-normal mobile:break-words"
              title={card.subject}
              onClick={(event) => {
                dropFocus(event);
                onOpen();
              }}
            >
              <span className="block truncate text-[13px] leading-5 mobile:line-clamp-2 mobile:whitespace-normal">
                <span className="text-xs font-semibold text-[#92400e]">{waitLabel(card.receivedAt, now)}</span> · {card.subject}
              </span>
              {replyStatus ? (
                <span className={`block text-[11px] font-medium leading-4 ${replyStatus === "failed" ? "text-[#b91c1c]" : "text-[#1d4ed8]"}`}>
                  {REPLY_STATUS_LABEL[replyStatus]}
                </span>
              ) : null}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function FoldedSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (count === 0) return null;
  return (
    <div className="mt-1.5">
      <button
        type="button"
        aria-expanded={open}
        className="flex h-7 w-full items-center gap-1 rounded-lg px-1 text-left font-medium text-[#6b5b4b] hover:bg-black/5 mobile:h-11"
        onClick={(event) => {
          dropFocus(event);
          setOpen(!open);
        }}
      >
        <ChevronRight className={`h-3.5 w-3.5 ${open ? "rotate-90" : ""}`} />
        <span className="text-xs">
          {title} ({count})
        </span>
      </button>
      {open ? <ul className="space-y-[3px]">{children}</ul> : null}
    </div>
  );
}

function FoldedRow({ item, note, draft, onOpen, children }: { item: InboxItem; note: string; draft?: boolean; onOpen: () => void; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 rounded-xl border border-black/10 bg-[#fbf8f1]/70 px-2 py-1.5">
      <PersonAvatar card={item} />
      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left mobile:min-h-11" onClick={(event) => { dropFocus(event); onOpen(); }}>
        <span className="block truncate text-[13px] font-semibold">{item.personName}</span>
        <span className="block truncate text-xs">{item.subject}</span>
        <span className="block break-words text-[11px] text-[#7a6651]">{note}</span>
        {draft && item.replyDraft ? <span className="mt-0.5 block line-clamp-2 break-words text-[11px] text-[#3f342a]">{item.replyDraft}</span> : null}
      </button>
      {children}
    </li>
  );
}

export function filterReason(item: InboxItem): string {
  if (item.triageOverride === "dismissed") return "Masqué par toi";
  return item.triageReason ?? "Filtré par l'agent";
}

export function InboxBoard({ onClose }: { onClose?: () => void }) {
  const { cards, now, loaded } = useInboxCards();
  const demo = useQgStore((state) => state.demoMode);
  const refreshInbox = useQgStore((state) => state.refreshInbox);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<InboxFilter | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const items = useQgStore((state) => state.inbox);
  const actOnInbox = useQgStore((state) => state.actOnInbox);
  if (!loaded) return null;
  const bySource = (item: InboxItem) => matchesInboxFilter(item.source, filter);
  const filtered = filteredItems(items).filter(bySource);
  const sending = sendingItems(items, now).filter(bySource);
  const sent = sentItems(items, now).filter(bySource);
  const shown = cards.filter(bySource);
  const emptyText = INBOX_FILTERS.find((entry) => entry.id === filter)?.empty ?? "Personne n'attend ta réponse";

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

  async function restore(item: InboxItem) {
    const ok = await actOnInbox([item.id], "restore");
    if (ok) toast.success(`${item.personName} : restauré`);
    else toast.error("Action non enregistrée, réessaie.");
  }

  return (
    <section
      aria-label="Ils attendent ta réponse"
      data-label-avoid
      // Short enough to stay above the desk monitor; the list scrolls past that.
      className="pointer-events-auto absolute right-3 top-14 max-[1279px]:top-[100px] flex max-h-[max(220px,calc(41vh-56px))] w-[408px] flex-col rounded-2xl border border-white/50 bg-[#f1eadc]/96 p-1.5 text-[#2a2118] shadow-lg backdrop-blur-md mobile:fixed mobile:inset-x-0 mobile:bottom-[var(--qg-nav)] mobile:top-auto mobile:z-40 mobile:h-[var(--qg-sheet-h)] mobile:max-h-none mobile:w-full mobile:rounded-b-none mobile:rounded-t-3xl mobile:p-2"
    >
      <span aria-hidden className="mx-auto mb-1 hidden h-1 w-10 shrink-0 rounded-full bg-black/20 mobile:block" />
      <header className="flex items-center gap-1.5 px-1 pb-1">
        <h2 className="min-w-0 truncate text-sm font-semibold">Ils attendent ta réponse</h2>
        <span className="rounded-full bg-[#2a2118] px-1.5 text-[11px] font-semibold text-[#f6f1e7]">{cards.length}</span>
        {demo ? <span className="rounded-full border border-[#d97706]/60 px-1.5 text-[10px] text-[#92400e] mobile:hidden">démo</span> : null}
        <button
          type="button"
          disabled={busy}
          className="ml-auto flex h-6 items-center gap-1 rounded-lg border border-black/15 bg-white px-2 text-[11px] font-medium hover:bg-[#efe6d4] disabled:opacity-60 mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:justify-center"
          aria-label="Actualiser"
          onClick={(event) => {
            dropFocus(event);
            void refresh();
          }}
        >
          <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
          <span className="text-[11px] mobile:hidden">Actualiser</span>
        </button>
        {onClose ? (
          <button type="button" aria-label="Fermer" className="h-6 w-6 rounded-lg hover:bg-black/5 mobile:h-11 mobile:w-11 mobile:shrink-0 mobile:rounded-full mobile:bg-black/8" onClick={onClose}>
            <X className="mx-auto h-3.5 w-3.5 mobile:h-5 mobile:w-5" />
          </button>
        ) : null}
      </header>
      <SourceFilters cards={cards} filter={filter} onChange={setFilter} />
      <div className="min-h-0 overflow-y-auto overscroll-contain pr-0.5 mobile:flex-1">
        {shown.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-[#6b5b4b]">{emptyText}</p>
        ) : (
          <ul className="space-y-[3px]">
            {shown.map((card) => (
              <Row key={card.id} card={card} now={now} onOpen={() => setOpenId(card.id)} />
            ))}
          </ul>
        )}
        <FoldedSection title="En cours d'envoi" count={sending.length}>
          {sending.map((item) => (
            <FoldedRow key={item.id} item={item} note={REPLY_STATUS_LABEL[item.replyStatus]} draft onOpen={() => setOpenId(item.id)} />
          ))}
        </FoldedSection>
        <FoldedSection title="Envoyés, en attente de retour" count={sent.length}>
          {sent.map((item) => (
            <FoldedRow key={item.id} item={item} note={REPLY_STATUS_LABEL[item.replyStatus]} draft onOpen={() => setOpenId(item.id)} />
          ))}
        </FoldedSection>
        <FoldedSection title="Sans réponse nécessaire" count={filtered.length}>
          {filtered.map((item) => (
            <FoldedRow key={item.id} item={item} note={filterReason(item)} onOpen={() => setOpenId(item.id)}>
              <button
                type="button"
                className="h-7 shrink-0 rounded-lg border border-black/15 bg-white px-2 font-medium hover:bg-[#efe6d4] mobile:h-11 mobile:px-3"
                onClick={(event) => {
                  dropFocus(event);
                  void restore(item);
                }}
              >
                <span className="text-xs">Restaurer</span>
              </button>
            </FoldedRow>
          ))}
        </FoldedSection>
      </div>
      {openId ? (
        <InboxDetail key={openId} itemId={openId} ids={cards.find((card) => card.ids.includes(openId))?.ids ?? [openId]} now={now} onSelect={setOpenId} onClose={() => setOpenId(null)} />
      ) : null}
    </section>
  );
}
