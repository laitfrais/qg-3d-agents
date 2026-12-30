/** « Ils attendent ta réponse » : règles pures, partagées par le client et les routes serveur. */

export const INBOX_SOURCES = ["slack", "discord", "mail", "whatsapp", "autre"] as const;
export type InboxSource = (typeof INBOX_SOURCES)[number];

export const SNOOZE_OPTIONS = ["2h", "evening", "tomorrow"] as const;
export type SnoozeOption = (typeof SNOOZE_OPTIONS)[number];

export const INBOX_ACTIONS = ["pin", "unpin", "snooze", "unsnooze", "answered"] as const;
export type InboxAction = (typeof INBOX_ACTIONS)[number];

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
};

/** One card per person (and per source): their threads stay together. */
export type InboxCard = InboxItem & { ids: string[] };

export const SOURCE_LABEL: Record<InboxSource, string> = {
  slack: "Slack",
  discord: "Discord",
  mail: "Mail",
  whatsapp: "WhatsApp",
  autre: "Autre",
};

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
  };
}

export function httpUrl(value: unknown): string | null {
  return typeof value === "string" && /^https?:\/\//i.test(value) ? value : null;
}

export function isInboxVisible(item: InboxItem, now: number): boolean {
  if (item.status === "answered") return false;
  if (item.status !== "snoozed" || !item.snoozeUntil) return true;
  return new Date(item.snoozeUntil).getTime() <= now;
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
  if (action === "answered") return { ...item, status: "answered", snoozeUntil: null };
  if (item.status === "answered") return item;
  if (action === "unsnooze") return { ...item, status: "pending", snoozeUntil: null };
  return { ...item, status: "snoozed", snoozeUntil: snoozeUntil(snooze ?? "2h") };
}
