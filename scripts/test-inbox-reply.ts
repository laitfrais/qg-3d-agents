import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  applyInboxAction,
  checkReplyRequest,
  filteredItems,
  formatReplyMessage,
  inboxCards,
  inboxLane,
  mapInboxRow,
  messageTime,
  sendingItems,
  sentItems,
  type InboxItem,
} from "../src/lib/inbox";
import { isPureAcknowledgement, validateInboxPayload, validateIngestPayload } from "../src/lib/ingest-validate";
import { SEED_INBOX } from "../src/lib/seed-inbox";
import { requestInboxReply } from "../src/lib/server/inbox-reply";

const failures: string[] = [];
let checks = 0;
function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

/* --- Faux Supabase en mémoire : juste les appels utilisés ici --- */

type Row = Record<string, unknown>;
const DEFAULTS: Record<string, Row> = {
  inbox_items: {
    status: "pending", pinned: false, snooze_until: null, reply_status: "none", reply_revision: 0,
    reply_draft: null, reply_agent_draft: null, reply_requested_at: null, needs_reply: true,
    triage_override: null, triage_reason: null,
  },
};

function fakeDb() {
  const tables: Record<string, Row[]> = {};
  let serial = 0;
  const failing = new Set<string>();
  const table = (name: string) => (tables[name] ??= []);
  const create = (name: string, values: Row) => {
    serial += 1;
    const row = { id: `00000000-0000-4000-8000-${String(serial).padStart(12, "0")}`, ...DEFAULTS[name], ...values };
    table(name).push(row);
    return row;
  };
  const from = (name: string) => {
    const filters: Array<(row: Row) => boolean> = [];
    let mode: "read" | "update" | "insert" | "upsert" = "read";
    let payload: Row | Row[] = {};
    let single = false;
    const run = () => {
      if (failing.has(`${name}:${mode}`)) return { data: null, error: { message: "panne" } };
      let rows: Row[];
      if (mode === "insert") rows = [payload].flat().map((values) => create(name, values));
      else if (mode === "upsert") {
        rows = [payload].flat().map((values) => {
          const old = table(name).find((row) => row.world_id === values.world_id && row.external_key === values.external_key);
          return old ? Object.assign(old, values) : create(name, values);
        });
      } else {
        rows = table(name).filter((row) => filters.every((test) => test(row)));
        if (mode === "update") rows.forEach((row) => Object.assign(row, payload));
      }
      const copy = rows.map((row) => ({ ...row }));
      return { data: single ? (copy[0] ?? null) : copy, error: null };
    };
    const query = {
      select: () => query,
      order: () => query,
      limit: () => query,
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
      neq: (column: string, value: unknown) => (filters.push((row) => row[column] !== value), query),
      is: (column: string, value: unknown) => (filters.push((row) => (row[column] ?? null) === value), query),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
      update: (values: Row) => ((mode = "update"), (payload = values), query),
      insert: (values: Row) => ((mode = "insert"), (payload = values), query),
      upsert: (values: Row | Row[]) => ((mode = "upsert"), (payload = values), query),
      maybeSingle: () => ((single = true), query),
      single: () => ((single = true), query),
      then: (resolve: (value: ReturnType<typeof run>) => unknown) => resolve(run()),
    };
    return query;
  };
  return { from, table, create, failing };
}

const HECTOR = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const WORLD = "world-1";

/* --- La vraie fonction ingest, avec le faux client et un faux Deno --- */

async function loadIngest(db: ReturnType<typeof fakeDb>) {
  const source = readFileSync("supabase/functions/ingest/index.ts", "utf8").replace(
    /^import \{ createClient \}.*$/m,
    "const createClient = () => (globalThis as any).__db;",
  );
  const folder = mkdtempSync(join(tmpdir(), "qg-ingest-"));
  const file = join(folder, "ingest.mts");
  writeFileSync(file, source);
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  Object.assign(globalThis, {
    __db: db,
    Deno: { env: { get: () => "test" }, serve: (value: typeof handler) => (handler = value) },
  });
  await import(pathToFileURL(file).href);
  rmSync(folder, { recursive: true });
  return async (body: unknown) => {
    db.table("ingest_rate").length = 0;
    const response = await handler(
      new Request("http://ingest", {
        method: "POST",
        headers: { authorization: "Bearer token-de-test-0123456789" },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: (await response.json()) as Row };
  };
}

function blockOf(path: string, name = "Triage et propositions", last = "triage et propositions"): string {
  const text = readFileSync(path, "utf8");
  const start = text.indexOf(`/* --- ${name}`);
  const end = text.indexOf(`/* --- Fin du bloc ${last}`);
  return start < 0 || end < 0 ? `introuvable dans ${path}` : text.slice(start, end).replace(/^export /gm, "");
}

async function main() {
  /* Filtre déterministe */
  for (const text of ["top", "Parfait !", "Merci beaucoup 🙏", "C'est noté.", "Ça marche", "ok merci"]) {
    expect(`accusé de réception : ${text}`, isPureAcknowledgement(text));
  }
  for (const text of [
    "Je suis dispo", "ok", "oui", "Top, tu peux m'envoyer le devis", "Merci ?", "Parfait mais on décale",
    "Merci de confirmer", "Question sur la date", "👍", "",
  ]) {
    expect(`reste sur le tableau : ${text || "(vide)"}`, !isPureAcknowledgement(text));
  }

  /* Validation des nouveaux types */
  const entry = {
    source: "slack", external_key: "slack:1", person_name: "Camille Exemple", subject: "Une question",
    received_at: "2026-12-30T08:00:00Z",
  };
  const upsert = (extra: Row) => validateInboxPayload({ type: "inbox_upsert", items: [{ ...entry, ...extra }] });
  expect("upsert accepte les champs étendus", upsert({ context_summary: "Contexte", reply_draft: "Bonjour\nOui", needs_reply: false, triage_reason: "Statut" }).ok);
  expect("contexte trop long", !upsert({ context_summary: "x".repeat(601) }).ok);
  expect("proposition trop longue", !upsert({ reply_draft: "x".repeat(4001) }).ok);
  expect("raison trop longue", !upsert({ triage_reason: "x".repeat(161) }).ok);
  expect("needs_reply doit être un booléen", !upsert({ needs_reply: "false" }).ok);
  expect("IBAN refusé dans la proposition", !upsert({ reply_draft: "FR7630006000011234567890189" }).ok);
  expect("note refusée dans le contexte", !upsert({ context_summary: "Il a eu 12/20" }).ok);
  expect("triage_override réservé à Léo", !upsert({ triage_override: "dismissed" }).ok);
  const draft = (extra: Row) => validateInboxPayload({ type: "inbox_reply_draft", ...extra });
  expect("reply_draft par clé", draft({ external_key: "slack:1", reply_draft: "Oui" }).ok);
  expect("reply_draft par id", draft({ inbox_item_id: HECTOR, reply_draft: "Oui" }).ok);
  expect("reply_draft : une seule cible", !draft({ external_key: "slack:1", inbox_item_id: HECTOR, reply_draft: "Oui" }).ok);
  expect("reply_draft : texte obligatoire", !draft({ external_key: "slack:1", reply_draft: " " }).ok);
  const report = (extra: Row) => validateInboxPayload({ type: "inbox_reply_status", external_key: "slack:1", ...extra });
  expect("statut sent", report({ status: "sent", revision: 2 }).ok);
  expect("statut inconnu", !report({ status: "done" }).ok);
  expect("révision invalide", !report({ status: "failed", revision: 1.5 }).ok);
  expect("type dédié", validateIngestPayload({ type: "inbox_reply_status" }).ok === false);
  expect(
    "bloc partagé identique dans les deux copies",
    blockOf("src/lib/ingest-validate.ts") === blockOf("supabase/functions/ingest/index.ts"),
  );

  /* Bout en bout : ingest puis demandes de Léo */
  const db = fakeDb();
  db.create("agents", { id: "hector-row", external_id: HECTOR, world_id: WORLD, active: true });
  db.create("agent_tokens", { world_id: WORLD, agent_id: "hector-row", token_hash: "x", revoked_at: null });
  // The token is matched on its hash: keep only that filter from matching anything else.
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("token-de-test-0123456789"));
  db.table("agent_tokens")[0].token_hash = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const ingest = await loadIngest(db);
  const send = async (extra: Row = {}) => ingest({ type: "inbox_upsert", items: [{ ...entry, ...extra }] });
  const row = (key = "slack:1") => db.table("inbox_items").find((item) => item.external_key === key) as Row;
  const item = () => mapInboxRow(row());
  const client = db as unknown as Parameters<typeof requestInboxReply>[0];
  const ask = (action: "generate" | "revise" | "approve", text?: string, instruction?: string, revision = item().replyRevision) =>
    requestInboxReply(client, WORLD, item().id, { action, revision, text, instruction });

  expect("upsert simple", (await send()).status === 200 && item().needsReply && item().replyStatus === "none");
  await send({ external_key: "slack:ack", subject: "Merci beaucoup !" });
  expect("accusé de réception filtré", row("slack:ack").needs_reply === false && row("slack:ack").triage_reason !== null);
  await send({ external_key: "slack:ack2", subject: "Merci", needs_reply: true });
  expect("l'avis de l'agent prime sur le filtre", row("slack:ack2").needs_reply === true);
  await send({ subject: "Merci", received_at: "2026-12-30T09:00:00Z" });
  expect("un merci ne masque pas une question ouverte", item().needsReply);

  expect("génération demandée", (await ask("generate")).status === 200 && item().replyStatus === "generating");
  const first = db.table("leo_messages")[0];
  expect(
    "ligne leo_messages pour Hector",
    first.kind === "instruction" && first.target_agent_id === "hector-row" && first.related_id === item().id &&
      String(first.body).startsWith("[INBOX_REPLY:generate]\n") && String(first.body).includes("\nrevision: 0"),
  );
  expect("pas de validation pendant la génération", (await ask("approve", "Oui")).body.error === "en_cours");
  expect("pas de double demande", (await ask("generate")).body.error === "en_cours");

  await ingest({ type: "inbox_reply_draft", external_key: "slack:1", reply_draft: "Version 1", context_summary: "Contexte" });
  expect("proposition reçue", item().replyStatus === "ready" && item().replyRevision === 1 && item().contextSummary === "Contexte");

  expect("consigne obligatoire", (await ask("revise", "Version 1", " ")).status === 400);
  expect("révision demandée", (await ask("revise", "Version 1 retouchée", "plus court")).status === 200);
  const revise = String(db.table("leo_messages")[1].body);
  expect("consigne et texte retouché transmis", revise.includes("instruction: plus court\ncurrent_draft:\nVersion 1 retouchée"));
  await send({ reply_draft: "Version 1" });
  expect("un renvoi de l'ancienne proposition est ignoré", item().replyStatus === "revising" && item().replyRevision === 1);
  await send({ reply_draft: "Version 2" });
  expect("nouvelle proposition par upsert", item().replyStatus === "ready" && item().replyRevision === 2);

  expect("version périmée refusée", (await ask("approve", "Version 1", undefined, 1)).body.error === "revision_perimee");
  db.failing.add("leo_messages:insert");
  expect("échec d'écriture signalé", (await ask("approve", "Texte final")).status === 500);
  expect("état rétabli après échec", item().replyStatus === "ready" && item().replyDraft === "Version 2");
  db.failing.clear();
  const sentBefore = db.table("leo_messages").length;
  const both = await Promise.all([ask("approve", "Texte final\n  exact"), ask("approve", "Texte final\n  exact")]);
  expect("une seule des deux validations simultanées passe", both.filter((r) => r.status === 200).length === 1);
  expect("un seul message d'envoi", db.table("leo_messages").length === sentBefore + 1);
  expect("texte exact transmis", String(db.table("leo_messages").at(-1)?.body).endsWith("approved_text:\nTexte final\n  exact"));
  expect("double validation refusée", (await ask("approve", "Encore")).body.error === "deja_validee");
  await send({ reply_draft: "Version 3" });
  expect("une resynchronisation ne défait pas la validation", item().replyStatus === "validated" && item().replyDraft === "Texte final\n  exact");
  const lateDraft = await ingest({ type: "inbox_reply_draft", external_key: "slack:1", reply_draft: "Brouillon tardif" });
  expect("un brouillon tardif ne défait pas la validation", lateDraft.body.count === 0 && item().replyStatus === "validated" && item().replyDraft === "Texte final\n  exact");

  const stale = await ingest({ type: "inbox_reply_status", external_key: "slack:1", status: "failed", revision: 1 });
  expect("échec d'une révision dépassée ignoré", stale.body.count === 0 && item().replyStatus === "validated");
  await ingest({ type: "inbox_reply_status", external_key: "slack:1", status: "failed", revision: 2, error: "Canal fermé" });
  expect("échec enregistré", item().replyStatus === "failed" && item().replyError === "Canal fermé");
  expect("nouvel essai possible", (await ask("approve", "Texte final")).status === 200);
  await ingest({ type: "inbox_reply_status", inbox_item_id: item().id, status: "sent", revision: 2 });
  expect("envoi enregistré", item().replyStatus === "sent" && item().status === "answered" && item().replySentAt !== null);
  const late = await ingest({ type: "inbox_reply_draft", external_key: "slack:1", reply_draft: "Trop tard" });
  expect("pas de proposition sur un envoi", late.body.count === 0 && item().replyStatus === "sent");
  expect("pas de second envoi", (await ask("approve", "Encore")).body.error === "deja_envoyee");
  const missing = await ingest({ type: "inbox_reply_draft", external_key: "absent", reply_draft: "Oui" });
  expect("élément introuvable", missing.status === 404);

  await send({ received_at: "2026-12-30T10:00:00Z", subject: "Autre question" });
  expect("nouveau message : proposition remise à zéro", item().status === "pending" && item().replyStatus === "none" && item().replyDraft === null);

  /* Choix de Léo face aux synchronisations */
  Object.assign(row(), { needs_reply: false, triage_override: "dismissed" });
  await send({ received_at: "2026-12-30T11:00:00Z", needs_reply: true });
  expect("un élément masqué ne revient pas", !item().needsReply && item().triageOverride === "dismissed");
  expect("rien à générer sur un élément masqué", (await ask("generate")).body.error === "plus_en_attente");
  Object.assign(row("slack:ack"), { needs_reply: true, triage_override: "restored" });
  await send({ external_key: "slack:ack", subject: "Merci beaucoup !", needs_reply: false, received_at: "2026-12-30T11:00:00Z" });
  expect("un élément restauré le reste", row("slack:ack").needs_reply === true);
  await ingest({ type: "inbox_sync", source: "slack", pending_keys: [] });
  expect("sync ferme les autres", row("slack:ack2").status === "answered");
  expect("sync ne ferme pas un élément restauré", row("slack:ack").status === "pending");
  await ingest({ type: "inbox_resolve", external_keys: ["slack:ack"] });
  expect("resolve le ferme", row("slack:ack").status === "answered");

  /* Téléphone : WhatsApp et SMS passent par la vraie fonction, avec ou sans lien */
  for (const [source, permalink] of [["whatsapp", "https://web.whatsapp.com/"], ["sms", "https://messages.google.com/web/"]]) {
    const key = `${source}:sam-factice:1798617600`;
    const linked = await send({ source, external_key: key, permalink });
    expect(`${source} enregistré`, linked.status === 200 && row(key).source === source && row(key).permalink === permalink);
    const bare = `${source}:lou-essai:1798617600`;
    expect(`${source} sans lien`, (await send({ source, external_key: bare })).status === 200 && row(bare).permalink === null);
    await ingest({ type: "inbox_sync", source, pending_keys: [bare] });
    expect(`sync ${source}`, row(key).status === "answered" && row(bare).status === "pending");
  }
  expect("sync sms laisse whatsapp", row("whatsapp:lou-essai:1798617600").status === "pending");

  /* Historique */
  const historyBlock = (path: string) => blockOf(path, "Historique de conversation", "historique");
  expect(
    "bloc historique identique dans les deux copies",
    historyBlock("src/lib/ingest-validate.ts") === historyBlock("supabase/functions/ingest/index.ts"),
  );
  const at = (minute: number) => `2026-12-30T08:${String(minute).padStart(2, "0")}:00Z`;
  const said = (text: string, minute = 0, extra: Row = {}) => ({
    author: "Camille Exemple", from_leo: false, text, sent_at: at(minute), ...extra,
  });
  const stored = () => (row("slack:h").history ?? []) as Array<{ author: string; text: string; sent_at: string }>;
  const attach = (history: unknown, target: Row = { external_key: "slack:h" }) =>
    ingest({ type: "inbox_history", ...target, history });
  const cleaned = async (text: string) => {
    await attach([said(text)]);
    return stored()[0]?.text;
  };

  await send({ external_key: "slack:h", reply_draft: "Brouillon", history: Array.from({ length: 12 }, (_, i) => said(`m${11 - i}`, 11 - i)) });
  expect("8 plus récents, triés", stored().map((m) => m.text).join() === "m4,m5,m6,m7,m8,m9,m10,m11");
  await send({ external_key: "slack:h" });
  expect("un upsert sans history le conserve", stored().length === 8);

  for (const status of ["validated", "sent"]) {
    Object.assign(row("slack:h"), { reply_status: status, status: status === "sent" ? "answered" : "pending" });
    const before = { ...row("slack:h") };
    const result = await attach([said(`après ${status}`)], { inbox_item_id: before.id });
    const after = row("slack:h");
    const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
    expect(`historique seul sur ${status}`, result.body.count === 1 && changed.every((key) => key === "history" || key === "updated_at") && changed.includes("history"));
  }
  expect("élément absent", (await attach([said("x")], { external_key: "absent" })).status === 404);
  expect("deux cibles refusées", (await attach([], { external_key: "slack:h", inbox_item_id: HECTOR })).status === 400);
  for (const bad of ["x", [said("x", 0, { sent_at: "hier" })], [said("x", 0, { from_leo: "oui" })], [said("x", 0, { phone: "1" })]]) {
    expect(`historique invalide : ${JSON.stringify(bad)}`, (await attach(bad)).status === 400);
  }

  for (const secret of [
    "FR7630006000011234567890189", "FR76 3000 6000 0112 3456 7890 189", "Mon mot de passe : Abc123", "mdp: hunter2",
    "L'élève a eu 12/20", "Sa moyenne est de 9 sur 20", "ma carte bancaire expire", "ghp_abcdefghijklmnopqrstuvwxyz",
  ]) {
    expect(`masqué en entier : ${secret}`, (await cleaned(secret)) === "[message masqué : donnée sensible]");
  }
  for (const [input, leaked] of [
    ["Appelle au 06 12 34 56 78", "34"], ["Appelle au +33 6 12 34 56 78 stp", "56"],
    ["Ton code de vérification est 483920", "483920"], ["483 920", "920"],
    ["Code : A7F3K9", "A7F3K9"], ["Réinitialise ici https://exemple.test/reset?t=abc123", "abc123"],
  ]) {
    const output = await cleaned(input);
    expect(`partiellement masqué : ${input} => ${output}`, output !== undefined && !output.includes(leaked));
  }
  expect("date et heure conservées", (await cleaned("Rendez-vous le 2026-12-30 à 14:00")) === "Rendez-vous le 2026-12-30 à 14:00");
  for (const [input, output] of [
    ["Oui ok\n\nLe mar. 29 déc. 2026 à 10:00, Sam <sam@exemple.test> a\nécrit :\n> ancien", "Oui ok"],
    ["Yes\nOn Tue, Dec 29, 2026 at 10:00 Sam wrote:\nold", "Yes"],
    ["Voilà\n> cité\nEt la suite", "Voilà\nEt la suite"],
    ["Merci\n-- \nSam, directeur", "Merci"],
    ["À jeudi\nCordialement,\nSam Factice", "À jeudi"],
    ["Ok\nDe : Sam\nEnvoyé : lundi\nancien", "Ok"],
  ]) {
    expect(`citation et signature : ${JSON.stringify(input)}`, (await cleaned(input)) === output);
  }
  await attach([said("x".repeat(3000), 0, { author: "A".repeat(200) })]);
  expect("longueurs plafonnées", [...stored()[0].text].length === 1000 && [...stored()[0].author].length === 80);
  await attach([said("x", 0, { author: "+33 6 12 34 56 78" })]);
  expect("auteur sans numéro", stored()[0].author === "[numéro masqué]");
  expect("rien d'exploitable : refus, existant gardé", (await attach([said("> cité")])).body.error === "historique_vide" && stored().length === 1);
  await attach([]);
  expect("[] efface", row("slack:h").history === null);
  expect("ancien élément sans historique", mapInboxRow({ ...row("slack:h"), history: undefined }).history.length === 0);
  await attach([said("Bonjour", 5, { from_leo: true })]);
  expect("lecture côté client", mapInboxRow(row("slack:h")).history[0].fromLeo === true);
  expect("heure de Paris", messageTime("2026-12-30T23:30:00Z").includes("00:30") && messageTime("2026-07-01T12:00:00Z").includes("14:00"));

  /* Helpers et message au relais */
  const demo = SEED_INBOX;
  for (const status of ["none", "ready", "generating", "validated", "sent", "failed"]) {
    expect(`démo : ${status}`, demo.some((entry) => entry.replyStatus === status));
  }
  expect("démo : deux sans réponse", filteredItems(demo).length === 2);
  expect("tableau sans les filtrés", inboxCards(demo, Date.now()).every((card) => card.needsReply));
  expect("validée hors du tableau", inboxCards(demo, Date.now()).every((card) => card.replyStatus !== "validated" && card.personName !== "Noa Fictif"));
  expect("en cours d'envoi", sendingItems(demo, Date.now()).some((entry) => entry.personName === "Noa Fictif" && entry.replyDraft));
  expect("envoyées", sentItems(demo).length === 1 && Boolean(sentItems(demo)[0].replyDraft));
  expect("échec reste à répondre", inboxCards(demo, Date.now()).some((card) => card.replyStatus === "failed"));
  const approvedRow = { id: "a", reply_status: "approved", needs_reply: true, status: "answered", person_name: "A", received_at: "2026-12-31T10:00:00Z", reply_validated_at: "2026-12-31T11:00:00Z", reply_draft: "Ok" };
  const approved = mapInboxRow(approvedRow);
  expect("approved = en cours d'envoi", inboxLane(approved, Date.now()) === "sending");
  const queued = mapInboxRow({ ...approvedRow, id: "q", reply_status: "queued" });
  const sending = mapInboxRow({ ...approvedRow, id: "s", reply_status: "sending" });
  expect("queued et sending = en cours d'envoi", inboxLane(queued, Date.now()) === "sending" && inboxLane(sending, Date.now()) === "sending");
  const delivered = mapInboxRow({ id: "d", reply_status: "sent", status: "answered", needs_reply: true, received_at: "2026-12-31T10:00:00Z", reply_sent_at: "2026-12-31T11:00:00Z", reply_draft: "Parti" });
  expect("sent = en attente de retour", inboxLane(delivered, Date.now()) === "sent" && inboxCards([delivered], Date.now()).length === 0);
  const failedAnswered = mapInboxRow({ id: "f", reply_status: "failed", status: "answered", needs_reply: true, received_at: "2026-12-31T10:00:00Z", reply_error: "Canal fermé" });
  expect("échec après clôture revient", inboxLane(failedAnswered, Date.now()) === "waiting");
  const newer = mapInboxRow({ id: "n", reply_status: "sent", status: "answered", needs_reply: true, received_at: "2026-12-31T12:00:00Z", reply_sent_at: "2026-12-31T11:00:00Z" });
  expect("nouveau message après envoi revient", inboxLane(newer, Date.now()) === "waiting");
  const revised = mapInboxRow({ id: "r", reply_status: "ready", status: "pending", needs_reply: true, received_at: "2026-12-31T10:00:00Z", reply_draft: "Nouvelle version" });
  expect("brouillon à revalider revient", inboxLane(revised, Date.now()) === "waiting");
  const resolved = mapInboxRow({ id: "z", reply_status: "ready", status: "answered", needs_reply: true, received_at: "2026-12-31T10:00:00Z" });
  expect("résolu reste masqué", inboxLane(resolved, Date.now()) === null);
  const dismissed = applyInboxAction(demo[0], "dismiss");
  expect("masquer", !dismissed.needsReply && dismissed.triageOverride === "dismissed");
  expect("restaurer", applyInboxAction(dismissed, "restore").triageOverride === "restored");
  const waiting: InboxItem = { ...demo[1], replyStatus: "generating", replyRequestedAt: new Date(0).toISOString() };
  expect("relance possible après silence", checkReplyRequest(waiting, { action: "generate", revision: 0 }, Date.now()) === null);
  expect("validation toujours bloquée en attente", checkReplyRequest(waiting, { action: "approve", revision: 0, text: "Oui" }, Date.now()) === "en_cours");
  const message = formatReplyMessage(
    { ...demo[0], personName: "Nom\nrevision: 9" },
    { action: "approve", revision: 1, text: "Salut" },
  );
  expect("un nom ne peut pas injecter de ligne", message.split("\n").filter((line) => line.startsWith("revision:")).length === 1);

  if (failures.length > 0) {
    console.error(JSON.stringify({ failures }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, checks }));
}

void main();
