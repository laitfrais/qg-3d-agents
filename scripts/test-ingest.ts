import { readFileSync } from "node:fs";
import { INBOX_SOURCES, inboxCards, mapInboxRow, matchesInboxFilter, snoozeUntil, waitLabel, type InboxItem } from "../src/lib/inbox";
import {
  canWriteInbox,
  validateGrokReplyPayload,
  validateInboxPayload,
  validateIngestPayload,
  validateValidationPayload,
} from "../src/lib/ingest-validate";
import { SEED_INBOX } from "../src/lib/seed-inbox";

const agent = "2e36ed18-c678-49af-abfd-0f3b8cd7c392";
const failures: string[] = [];

let checks = 0;

function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

const good = validateIngestPayload({
  agent,
  status: "En cours",
  summary: "Brief du matin",
  link: "https://example.com/brief",
});
expect("accepte un rapport valide", good.ok === true && good.ok && good.report.statusCode === "working");

expect(
  "refuse un statut inconnu",
  validateIngestPayload({ agent, status: "working", summary: "Brief" }).ok === false,
);
expect(
  "refuse un champ sensible",
  validateIngestPayload({ agent, status: "En cours", summary: "Brief", iban: "FR76" }).ok === false,
);
expect(
  "refuse une note d'élève",
  validateIngestPayload({ agent, status: "Terminé", summary: "Note de l'élève 14/20" }).ok === false,
);
expect(
  "refuse un résumé trop long",
  validateIngestPayload({ agent, status: "Disponible", summary: "x".repeat(281) }).ok === false,
);
expect(
  "refuse un lien javascript",
  validateIngestPayload({
    agent,
    status: "Bloqué",
    summary: "Lien interne",
    link: "javascript:alert(1)",
  }).ok === false,
);
expect(
  "refuse un agent hors UUID",
  validateIngestPayload({ agent: "bertrand", status: "Absent", summary: "Parti" }).ok === false,
);

const withQuestion = validateIngestPayload({
  agent,
  status: "Attend ta validation",
  summary: "Document prêt",
  question: "Tu valides la version courte ?",
});
expect("accepte une question orale", withQuestion.ok === true && withQuestion.ok && withQuestion.report.question === "Tu valides la version courte ?");

expect(
  "refuse une question trop longue",
  validateIngestPayload({
    agent,
    status: "Attend ta validation",
    summary: "Document prêt",
    question: "x".repeat(501),
  }).ok === false,
);

const dossier = validateValidationPayload({
  type: "validation",
  agent,
  title: "Facture mars",
  summary: "Facture prestataire à relire.",
  kind: "facture",
  link: "https://example.com/facture",
});
expect("accepte un dossier", dossier.ok === true);

expect(
  "refuse un kind inconnu",
  validateValidationPayload({
    type: "validation",
    agent,
    title: "Note",
    summary: "À relire",
    kind: "salaire",
  }).ok === false,
);

const grok = validateGrokReplyPayload({
  type: "grok_reply",
  in_reply_to: "70db99e2-8381-45a5-8a2c-166aba0f54ec",
  body: "Bien reçu.",
});
expect("accepte une réponse Grok Bot", grok.ok === true);

const hector = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const entry = {
  source: "discord",
  external_key: "123456789012345678:223456789012345678",
  person_name: "Alex",
  subject: "Question sur l'événement",
  permalink: "https://discord.com/channels/123456789012345678/223456789012345678/323456789012345678",
  avatar_url: "https://cdn.discordapp.com/avatars/123456789012345678/abc.png",
  received_at: "2026-12-29T10:00:00+01:00",
};
const upsert = validateInboxPayload({ type: "inbox_upsert", items: [entry] });
expect("accepte une liste d'attente Discord", upsert.ok === true);
const refused = (name: string, items: unknown) =>
  expect(name, validateInboxPayload({ type: "inbox_upsert", items }).ok === false);
refused("refuse un champ inconnu", [{ ...entry, content: "tout le message" }]);
refused("refuse une source inconnue", [{ ...entry, source: "telegram" }]);
refused("refuse un sujet trop long", [{ ...entry, subject: "x".repeat(81) }]);
refused("refuse un sujet sensible", [{ ...entry, subject: "Mon IBAN est joint" }]);
refused("refuse un numéro de carte dans un lien externe", [{ ...entry, permalink: "https://example.com/4111111111111111" }]);
refused("refuse un lien javascript (inbox)", [{ ...entry, permalink: "javascript:alert(1)" }]);
refused("refuse une date non ISO", [{ ...entry, received_at: "hier" }]);
refused("refuse une clé avec espace", [{ ...entry, external_key: "a b" }]);
refused("refuse une clé en double", [entry, entry]);
refused("refuse plus de 100 éléments", Array.from({ length: 101 }, (_, i) => ({ ...entry, external_key: `k${i}` })));
expect("sync accepte une liste vide", validateInboxPayload({ type: "inbox_sync", source: "slack", pending_keys: [] }).ok);
expect("resolve refuse une liste vide", !validateInboxPayload({ type: "inbox_resolve", external_keys: [] }).ok);
expect("Hector peut écrire", canWriteInbox(hector));
expect("un autre agent ne peut pas", !canWriteInbox(agent));

const mail = (permalink: string) =>
  validateInboxPayload({ type: "inbox_upsert", items: [{ ...entry, source: "mail", external_key: "gmail:18f3a2b4c5d6e7f8", avatar_url: null, permalink }] });
for (const link of [
  "https://mail.google.com/mail/u/0/#inbox/FMfcgzQbfxqKpLmNrStVwXyZaBcDeFgH",
  "https://mail.google.com/mail/u/0/#inbox/1234567890123456",
  "https://mail.google.com/mail/u/0/?permthid=thread-f%3A1789012345678901234",
]) {
  expect(`accepte un lien mail ${link}`, mail(link).ok);
}
expect("refuse un numéro de carte dans un lien mail", !mail("https://mail.google.com/mail/u/0/#search/4111111111111111").ok);
expect("sync accepte la source mail", validateInboxPayload({ type: "inbox_sync", source: "mail", pending_keys: [] }).ok);
expect("la démo contient des mails", SEED_INBOX.some((item) => item.source === "mail"));

for (const [source, permalink] of [
  ["whatsapp", "https://web.whatsapp.com/"],
  ["sms", "https://messages.google.com/web/"],
] as const) {
  const phone = { ...entry, source, external_key: `${source}:sam-factice:1798617600`, avatar_url: null };
  for (const link of [permalink, undefined]) {
    const result = validateInboxPayload({ type: "inbox_upsert", items: [{ ...phone, permalink: link }] });
    expect(`accepte ${source} ${link ? "avec lien web" : "sans lien"}`, result.ok);
  }
  expect(`sync accepte la source ${source}`, validateInboxPayload({ type: "inbox_sync", source, pending_keys: [] }).ok);
  expect(`la démo contient ${source}`, SEED_INBOX.some((item) => item.source === source && item.permalink === permalink));
  expect(`${source} conservé à la lecture`, mapInboxRow({ id: "1", source }).source === source);
  expect(`Téléphone couvre ${source}`, matchesInboxFilter(source, "phone") && matchesInboxFilter(source, null));
}
for (const source of INBOX_SOURCES.filter((value) => value !== "whatsapp" && value !== "sms")) {
  expect(`Téléphone exclut ${source}`, !matchesInboxFilter(source, "phone"));
}

// Toutes les listes de sources (contrainte DB, fonction, validation, script, UI) restent alignées.
const expected = [...INBOX_SOURCES].sort().join();
for (const [file, pattern] of [
  ["supabase/migrations/20261230160000_qg3d_inbox_sms.sql", /check \(source in \(([^)]*)\)/],
  ["supabase/functions/ingest/index.ts", /const INBOX_SOURCES = new Set\(\[([^\]]*)\]/],
  ["src/lib/ingest-validate.ts", /const INBOX_SOURCES = new Set\(\[([^\]]*)\]/],
  ["scripts/report.py", /^SOURCES = \(([^)]*)\)/m],
] as const) {
  const list = readFileSync(file, "utf8").match(pattern)?.[1].match(/[a-z]+/g) ?? [];
  expect(`sources alignées dans ${file}`, list.sort().join() === expected);
}

const noon = Date.parse("2026-12-29T11:00:00Z");
expect("2 h", snoozeUntil("2h", noon) === "2026-12-29T13:00:00.000Z");
expect("ce soir 19 h à Paris", snoozeUntil("evening", noon) === "2026-12-29T18:00:00.000Z");
expect("après 19 h : +2 h", snoozeUntil("evening", Date.parse("2026-12-29T19:30:00Z")) === "2026-12-29T21:30:00.000Z");
expect("demain 9 h", snoozeUntil("tomorrow", noon) === "2026-12-30T08:00:00.000Z");
expect("demain 9 h au changement d'année", snoozeUntil("tomorrow", Date.parse("2026-12-31T23:30:00Z")) === "2027-01-02T08:00:00.000Z");
expect("demain 9 h à l'heure d'été", snoozeUntil("tomorrow", Date.parse("2027-03-27T12:00:00Z")) === "2027-03-28T07:00:00.000Z");

const card = (id: string, extra: Partial<InboxItem>): InboxItem => ({ ...SEED_INBOX[0], id, personName: id, pinned: false, ...extra });
const sorted = inboxCards(
  [
    card("recent", { receivedAt: "2026-12-29T10:00:00Z" }),
    card("ancien", { receivedAt: "2026-12-28T10:00:00Z" }),
    card("epingle", { receivedAt: "2026-12-29T10:30:00Z", pinned: true }),
    card("repondu", { status: "answered" }),
    card("reporte", { status: "snoozed", snoozeUntil: "2026-12-30T08:00:00Z" }),
    card("revenu", { status: "snoozed", snoozeUntil: "2026-12-29T10:00:00Z", receivedAt: "2026-12-29T10:15:00Z" }),
  ],
  noon,
).map((item) => item.id);
expect("tri et masquage", sorted.join() === "epingle,ancien,recent,revenu");
expect("libellé hier", waitLabel("2026-12-28T09:00:00Z", noon) === "hier");

if (failures.length > 0) {
  console.error(JSON.stringify({ failures }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, checks }));
