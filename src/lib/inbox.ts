/** « Ils attendent ta réponse » : règles pures, partagées par le client et les routes serveur. */

export const INBOX_SOURCES = ["slack", "discord", "mail", "whatsapp", "sms", "autre"] as const;
export type InboxSource = (typeof INBOX_SOURCES)[number];

export const SNOOZE_OPTIONS = ["2h", "evening", "tomorrow"] as const;
export type SnoozeOption = (typeof SNOOZE_OPTIONS)[number];

export const INBOX_ACTIONS = ["pin", "unpin", "snooze", "unsnooze", "answered", "dismiss", "restore"] as const;
export type InboxAction = (typeof INBOX_ACTIONS)[number];

export const REPLY_STATUSES = ["none", "generating", "revising", "ready", "validated", "sent", "failed"] as const;
export type ReplyStatus = (typeof REPLY_STATUSES)[number];

/**
 * Stored reply_status values, plus the names an agent may write for the same step.
 * validated: Léo approved the draft and the send is queued.
 * sent: the reply left and the thread waits for the other person.
 */
const REPLY_STATUS_ALIAS: Record<string, ReplyStatus> = {
  approved: "validated",
  queued: "validated",
  sending: "validated",
  awaiting_reply: "sent",
  waiting_reply: "sent",
};

export function normalizeReplyStatus(value: unknown): ReplyStatus {
  const raw = String(value ?? "none");
  return REPLY_STATUSES.find((status) => status === raw) ?? REPLY_STATUS_ALIAS[raw] ?? "none";
}

export const REPLY_ACTIONS = ["generate", "revise", "approve"] as const;
export type ReplyAction = (typeof REPLY_ACTIONS)[number];

export const REPLY_MAX_DRAFT = 4000;
export const REPLY_MAX_INSTRUCTION = 1000;
/** Au-delà, une génération ou une révision sans réponse peut être relancée. */
export const REPLY_STALE_MS = 10 * 60_000;

export const REPLY_STATUS_LABEL: Record<ReplyStatus, string> = {
  none: "Pas de proposition",
  generating: "Génération en cours",
  revising: "Révision en cours",
  ready: "Proposition prête",
  validated: "Validée, envoi en attente",
  sent: "Envoyée",
  failed: "Échec",
};

export type HistoryEntry = { author: string; fromLeo: boolean; text: string; sentAt: string };

export type InboxItem = {
  id: string;
  source: InboxSource;
  externalKey: string;
  personName: string;
  avatarUrl: string | null;
  subject: string;
  permalink: string | null;
  receivedAt: string;
  status: "pending" | "answered" | "snoozed";
  snoozeUntil: string | null;
  pinned: boolean;
  contextSummary: string | null;
  replyDraft: string | null;
  replyRevision: number;
  replyStatus: ReplyStatus;
  replyError: string | null;
  replyRequestedAt: string | null;
  replyValidatedAt: string | null;
  replySentAt: string | null;
  needsReply: boolean;
  triageReason: string | null;
  triageOverride: "dismissed" | "restored" | null;
  history: HistoryEntry[];
};

/** One card per person (and per source): their threads stay together. */
export type InboxCard = InboxItem & { ids: string[] };

export const SOURCE_LABEL: Record<InboxSource, string> = {
  slack: "Slack",
  discord: "Discord",
  mail: "Mail",
  whatsapp: "WhatsApp",
  sms: "SMS",
  autre: "Autre",
};

/** Filtres du tableau : « Téléphone » regroupe WhatsApp et SMS. */
export const INBOX_FILTERS = [
  { id: "slack", label: "Slack", sources: ["slack"], empty: "Aucun message Slack en attente" },
  { id: "discord", label: "Discord", sources: ["discord"], empty: "Aucun message Discord en attente" },
  { id: "mail", label: "Mail", sources: ["mail"], empty: "Aucun mail en attente" },
  { id: "phone", label: "Téléphone", sources: ["whatsapp", "sms"], empty: "Aucun message sur ton téléphone en attente" },
] as const satisfies readonly { id: string; label: string; sources: readonly InboxSource[]; empty: string }[];
export type InboxFilter = (typeof INBOX_FILTERS)[number]["id"];

/** Sans filtre (null), toutes les sources passent. */
export function matchesInboxFilter(source: InboxSource, filter: InboxFilter | null): boolean {
  return !filter || INBOX_FILTERS.some((entry) => entry.id === filter && (entry.sources as readonly InboxSource[]).includes(source));
}

export function mapInboxRow(row: Record<string, unknown>): InboxItem {
  const source = String(row.source ?? "autre") as InboxSource;
  const status = String(row.status ?? "pending");
  return {
    id: String(row.id),
    source: INBOX_SOURCES.includes(source) ? source : "autre",
    externalKey: String(row.external_key ?? ""),
    personName: String(row.person_name ?? ""),
    avatarUrl: httpUrl(row.avatar_url),
    subject: String(row.subject ?? ""),
    permalink: httpUrl(row.permalink),
    receivedAt: String(row.received_at ?? ""),
    status: status === "answered" || status === "snoozed" ? status : "pending",
    snoozeUntil: row.snooze_until ? String(row.snooze_until) : null,
    pinned: Boolean(row.pinned),
    contextSummary: row.context_summary ? String(row.context_summary) : null,
    replyDraft: row.reply_draft ? String(row.reply_draft) : null,
    replyRevision: Number(row.reply_revision ?? 0),
    replyStatus: normalizeReplyStatus(row.reply_status),
    replyError: row.reply_error ? String(row.reply_error) : null,
    replyRequestedAt: row.reply_requested_at ? String(row.reply_requested_at) : null,
    replyValidatedAt: row.reply_validated_at ? String(row.reply_validated_at) : null,
    replySentAt: row.reply_sent_at ? String(row.reply_sent_at) : null,
    needsReply: row.needs_reply !== false,
    triageReason: row.triage_reason ? String(row.triage_reason) : null,
    triageOverride: row.triage_override === "dismissed" || row.triage_override === "restored" ? row.triage_override : null,
    history: mapHistory(row.history),
  };
}

function mapHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw: Record<string, unknown> | null) =>
    raw && typeof raw.text === "string" && typeof raw.sent_at === "string"
      ? [{ author: String(raw.author ?? ""), fromLeo: raw.from_leo === true, text: raw.text, sentAt: raw.sent_at }]
      : [],
  );
}

const MESSAGE_TIME = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function messageTime(sentAt: string): string {
  const time = Date.parse(sentAt);
  return Number.isFinite(time) ? MESSAGE_TIME.format(time) : "";
}

export function httpUrl(value: unknown): string | null {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;
}

function messageAfter(item: InboxItem, stamp: string | null): boolean {
  if (!stamp) return false;
  const received = Date.parse(item.receivedAt);
  const mark = Date.parse(stamp);
  return Number.isFinite(received) && Number.isFinite(mark) && received > mark;
}

/** A newer incoming message, or a send failure, puts the thread back in front of Léo. */
export function replyReturned(item: InboxItem): boolean {
  if (item.replyStatus === "failed") return true;
  if (item.replyStatus === "validated") return messageAfter(item, item.replyValidatedAt);
  if (item.replyStatus === "sent") return messageAfter(item, item.replySentAt);
  return false;
}

function snoozeHolds(item: InboxItem, now: number): boolean {
  return item.status === "snoozed" && Boolean(item.snoozeUntil) && new Date(item.snoozeUntil as string).getTime() > now;
}

/**
 * Where the thread sits on the board.
 * waiting: Léo still has to answer. This is the only set counted by the desk badge.
 * sending: approved, queued, or sending.
 * sent: delivered, waiting for the other person.
 */
export function inboxLane(item: InboxItem, now: number): "waiting" | "sending" | "sent" | null {
  if (!item.needsReply) return null;
  if (item.replyStatus === "validated" && !replyReturned(item)) return "sending";
  if (item.replyStatus === "sent" && !replyReturned(item)) return "sent";
  if (snoozeHolds(item, now)) return null;
  if (item.replyStatus === "failed") return "waiting";
  if (replyReturned(item)) return "waiting";
  if (item.status === "answered") return null;
  return "waiting";
}

export function isInboxVisible(item: InboxItem, now: number): boolean {
  return inboxLane(item, now) === "waiting";
}

/** Visible people: pinned first, then whoever has been waiting the longest. */
export function inboxCards(items: InboxItem[], now: number): InboxCard[] {
  const cards = new Map<string, InboxCard>();
  const oldestFirst = items
    .filter((item) => isInboxVisible(item, now))
    .sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt));
  for (const item of oldestFirst) {
    const key = `${item.source}|${item.personName.trim().toLocaleLowerCase("fr")}|${item.avatarUrl ?? ""}`;
    const card = cards.get(key);
    if (!card) {
      cards.set(key, { ...item, ids: [item.id] });
      continue;
    }
    card.ids.push(item.id);
    card.pinned = card.pinned || item.pinned;
    card.permalink = card.permalink ?? item.permalink;
  }
  return [...cards.values()].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
  );
}

export function waitLabel(receivedAt: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(receivedAt)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  if (hours < 48) return "hier";
  return `il y a ${Math.floor(hours / 24)} j`;
}

const PARIS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function parisParts(time: number) {
  const parts = Object.fromEntries(PARIS.formatToParts(time).map((part) => [part.type, Number(part.value)]));
  return parts as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

function parisOffset(time: number): number {
  const p = parisParts(time);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(time / 1000) * 1000;
}

/** Instant of a Paris wall-clock hour (daylight saving safe for morning and evening hours). */
function parisTime(year: number, month: number, day: number, hour: number): number {
  const wall = Date.UTC(year, month - 1, day, hour);
  return wall - parisOffset(wall - parisOffset(wall));
}

export function snoozeUntil(option: SnoozeOption, now = Date.now()): string {
  const twoHours = now + 2 * 3_600_000;
  if (option === "2h") return new Date(twoHours).toISOString();
  const today = parisParts(now);
  if (option === "evening") {
    const evening = parisTime(today.year, today.month, today.day, 19);
    return new Date(evening > now ? evening : twoHours).toISOString();
  }
  // Date.UTC carries day + 1 over month and year ends.
  return new Date(parisTime(today.year, today.month, today.day + 1, 9)).toISOString();
}

/** Local effect of an action, identical to what the server route writes. */
export function applyInboxAction(item: InboxItem, action: InboxAction, snooze?: SnoozeOption): InboxItem {
  if (action === "pin") return { ...item, pinned: true };
  if (action === "unpin") return { ...item, pinned: false };
  if (action === "dismiss") return { ...item, needsReply: false, triageOverride: "dismissed" };
  if (action === "restore") return { ...item, needsReply: true, triageOverride: "restored" };
  if (action === "answered") return { ...item, status: "answered", snoozeUntil: null };
  if (item.status === "answered") return item;
  if (action === "unsnooze") return { ...item, status: "pending", snoozeUntil: null };
  return { ...item, status: "snoozed", snoozeUntil: snoozeUntil(snooze ?? "2h") };
}

/** « Sans réponse nécessaire » : filtrés par l'agent ou masqués par Léo, les plus récents d'abord. */
export function filteredItems(items: InboxItem[]): InboxItem[] {
  return items
    .filter((item) => !item.needsReply && item.status !== "answered")
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
}

export function sendingItems(items: InboxItem[], now: number): InboxItem[] {
  return items
    .filter((item) => inboxLane(item, now) === "sending")
    .sort((a, b) => Date.parse(b.replyValidatedAt ?? b.receivedAt) - Date.parse(a.replyValidatedAt ?? a.receivedAt));
}

export function sentItems(items: InboxItem[], now = Date.now()): InboxItem[] {
  return items
    .filter((item) => inboxLane(item, now) === "sent")
    .sort((a, b) => Date.parse(b.replySentAt ?? b.receivedAt) - Date.parse(a.replySentAt ?? a.receivedAt));
}

export function replyIsStale(item: InboxItem, now: number): boolean {
  if (item.replyStatus !== "generating" && item.replyStatus !== "revising") return false;
  return !item.replyRequestedAt || now - Date.parse(item.replyRequestedAt) >= REPLY_STALE_MS;
}

export type ReplyError =
  | "deja_envoyee"
  | "deja_validee"
  | "en_cours"
  | "plus_en_attente"
  | "revision_perimee"
  | "texte_invalide"
  | "consigne_invalide";

export const REPLY_ERROR_LABEL: Record<ReplyError | "donnee_sensible" | "conflit", string> = {
  deja_envoyee: "Cette réponse a déjà été envoyée.",
  deja_validee: "Déjà validée : l'envoi est en attente.",
  en_cours: "Une proposition est en préparation.",
  plus_en_attente: "Cette discussion n'attend plus de réponse.",
  revision_perimee: "Une version plus récente existe : relis-la avant de continuer.",
  texte_invalide: "Le texte est vide ou dépasse 4000 caractères.",
  consigne_invalide: "Écris ou dicte une consigne (1000 caractères max).",
  donnee_sensible: "Donnée sensible détectée (IBAN, carte, mot de passe ou note) : retire-la.",
  conflit: "La discussion vient de changer, réessaie.",
};

/** Why an action cannot start in the current state (double validation, running request...). */
export function replyBlocker(item: InboxItem, action: ReplyAction, now: number): ReplyError | null {
  if (item.replyStatus === "sent" && !replyReturned(item)) return "deja_envoyee";
  if (!item.needsReply) return "plus_en_attente";
  if (item.status === "answered" && !replyReturned(item)) return "plus_en_attente";
  if (item.replyStatus === "validated" && !replyReturned(item)) return "deja_validee";
  const pending = item.replyStatus === "generating" || item.replyStatus === "revising";
  // A silent request may be asked again, but never validated over: its draft could still arrive.
  if (pending && (action === "approve" || !replyIsStale(item, now))) return "en_cours";
  return null;
}

export type ReplyRequest = { action: ReplyAction; revision: number; text?: string; instruction?: string };

export function checkReplyRequest(item: InboxItem, request: ReplyRequest, now: number): ReplyError | null {
  const blocked = replyBlocker(item, request.action, now);
  if (blocked) return blocked;
  if (request.revision !== item.replyRevision) return "revision_perimee";
  const text = request.text ?? "";
  if (text.length > REPLY_MAX_DRAFT || (request.action === "approve" && !text.trim())) return "texte_invalide";
  if (request.action === "revise") {
    const instruction = (request.instruction ?? "").trim();
    if (!instruction || instruction.length > REPLY_MAX_INSTRUCTION) return "consigne_invalide";
  }
  return null;
}

/** Local state after an accepted request, identical to what the server writes. */
export function applyReplyRequest(item: InboxItem, request: ReplyRequest, now: number): InboxItem {
  const text = request.text?.trim() ? request.text : item.replyDraft;
  if (request.action === "approve") {
    return { ...item, replyDraft: text, replyStatus: "validated", replyError: null, replyValidatedAt: new Date(now).toISOString() };
  }
  return {
    ...item,
    replyDraft: text,
    replyStatus: request.action === "generate" ? "generating" : "revising",
    replyError: null,
    replyRequestedAt: new Date(now).toISOString(),
  };
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * Body of the leo_messages row read by the 5-minute relay. One « key: value » per line;
 * the multi-line block (approved_text or current_draft) is always last and runs to the end.
 */
export function formatReplyMessage(item: InboxItem, request: ReplyRequest): string {
  const lines = [
    `[INBOX_REPLY:${request.action}]`,
    `inbox_item_id: ${item.id}`,
    `external_key: ${item.externalKey}`,
    `source: ${item.source}`,
    `person_name: ${oneLine(item.personName)}`,
    `subject: ${oneLine(item.subject)}`,
    `revision: ${request.revision}`,
  ];
  if (request.action === "revise") lines.push(`instruction: ${oneLine(request.instruction ?? "")}`);
  if (request.action === "approve") lines.push("approved_text:", request.text ?? "");
  else if (request.action === "revise") lines.push("current_draft:", request.text?.trim() ? request.text : (item.replyDraft ?? ""));
  return lines.join("\n");
}
