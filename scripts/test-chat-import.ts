import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  canImportChat,
  IMPORT_GRADES_MASK,
  maskImportedText,
  validateChatImportPayload,
} from "../src/lib/ingest-validate";

const grokBot = "70db99e2-8381-45a5-8a2c-166aba0f54ec";
const hector = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const failures: string[] = [];
let checks = 0;

function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

/* --- Validation --- */

const message = { external_key: "gb:1", side: "leo", body: "Salut", created_at: "2026-12-30T09:00:00Z" };
const check = (extra: Record<string, unknown>, top: Record<string, unknown> = {}) =>
  validateChatImportPayload({ type: "chat_import", agent_id: hector, messages: [{ ...message, ...extra }], ...top });

expect("accepte un message", check({}).ok);
expect("refuse un champ inconnu", !check({}, { world_id: hector }).ok);
expect("refuse un champ inconnu dans un message", !check({ delivered_at: null }).ok);
expect("refuse une clé avec espace", !check({ external_key: "a b" }).ok);
expect("refuse une clé trop longue", !check({ external_key: "a".repeat(201) }).ok);
expect("refuse un côté inconnu", !check({ side: "user" }).ok);
expect("refuse un corps vide", !check({ body: " " }).ok);
expect("refuse un corps trop long", !check({ body: "x".repeat(4001) }).ok);
expect("refuse une date sans fuseau", !check({ created_at: "2026-12-30T09:00:00" }).ok);
expect("refuse un agent invalide", !check({}, { agent_id: "x" }).ok);
expect("refuse 51 messages", !check({}, { messages: Array.from({ length: 51 }, (_, i) => ({ ...message, external_key: `k${i}` })) }).ok);
expect("refuse une clé répétée", !check({}, { messages: [message, message] }).ok);
expect("seul Grok Bot importe", canImportChat(grokBot) && !canImportChat(hector));

/* --- Masquage --- */

// Valeurs factices, assemblées pour ne pas ressembler à des secrets dans le dépôt.
const secrets = [
  "sb_secret_" + "abcDEF123456",
  "sk-" + "proj-abcdefghij1234567890",
  "xoxb-" + "1234567890-abcdefgh",
  "ghp_" + "abcdefghijklmnop1234",
  "eyJ" + "hbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123",
  "FR76 3000 6000 0112 3456 7890 189",
  "4111 1111 1111 1111",
];
for (const secret of secrets) {
  const out = maskImportedText(`Voici : ${secret} fin`);
  expect(`masque ${secret.slice(0, 8)}`, out === "Voici : [masqué] fin");
}
const values: Array<[string, string]> = [
  ["Authorization: Bearer abc123def456", "abc123def456"],
  ["le mot de passe est Soleil42!", "Soleil42"],
  ["**Mot de passe** : `hunter2`", "hunter2"],
  ["mot de passe du wifi : bonjour", "bonjour"],
  ["mdp Azerty123", "Azerty123"],
  ["password=swordfish", "swordfish"],
  ["clé API : 9f8e7d6c5b4a3210", "9f8e7d6c5b4a3210"],
  ["QG_AGENT_TOKEN=qg_court", "qg_court"],
  ["postgres://admin:s3cretpw@db.local/x", "s3cretpw"],
];
for (const [text, value] of values) {
  const out = maskImportedText(text);
  expect(`masque la valeur de « ${text} »`, out.includes("[masqué]") && !out.includes(value));
}
for (const text of [
  "J'ai réinitialisé le mot de passe du compte, regarde tes mails.",
  "Le mot de passe est expiré.",
  "Il manque l'IBAN du prestataire et le RIB.",
  "La facture 2026-00123 de 1 250,00 € part le 12/01.",
  "Le token Bearer est obligatoire sur cette route.",
  "La moyenne de la classe est de 12,5/20.",
  "Le devoir est noté sur 20, barème à relire.",
  "Voir https://discord.com/channels/123456789012345678/987654321098765432",
  "**Fait** : [lien](https://example.com)\n- un\n- deux",
]) {
  expect(`laisse passer « ${text} »`, maskImportedText(text) === text);
}
for (const text of [
  "Dupont : 14/20",
  "- Marie Curie 12,5/20",
  "Léa a eu 8 sur 20 au contrôle",
  "J'ai mis 16/20 à Karim",
  "La copie de l'élève Jules mérite 9/20",
  "| Élève | Note |\n|---|---|\n| Léa | 14 |",
]) {
  expect(`retire « ${text} »`, maskImportedText(text) === IMPORT_GRADES_MASK);
}
const graded = check({ body: "Dupont : 14/20", attachments: [{ name: "a.txt", mime: "text/plain", data_base64: "c2FsdXQ=" }] });
expect("un message de notes perd ses fichiers", graded.ok && graded.report.messages[0].files.length === 0);
const signal = check({ body: "qg_signal:meeting" });
expect("un import n'est jamais un signal", signal.ok && !signal.report.messages[0].body.startsWith("qg_signal:"));

/* --- Miroir Deno --- */

const mirror = readFileSync("supabase/functions/ingest/index.ts", "utf8");
const source = readFileSync("src/lib/ingest-validate.ts", "utf8");
const block = (text: string) =>
  text.slice(text.indexOf("/* --- Import de conversations"), text.indexOf("/* --- Fin import")).replace(/export /g, "");
expect("miroir ingest : import", block(source).length > 100 && block(source) === block(mirror));

/* --- La fonction réelle, avec une base en mémoire --- */

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const uploads: string[] = [];
const rows = (name: string) => (tables[name] ??= []);

function query(name: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let write: (() => { data: Row[]; error: { code: string } | null }) | null = null;
  const run = () => write?.() ?? { data: rows(name).filter((row) => filters.every((f) => f(row))), error: null };
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), builder),
    is: (key: string, value: unknown) => (filters.push((row) => (row[key] ?? null) === value), builder),
    in: (key: string, list: unknown[]) => (filters.push((row) => list.includes(row[key])), builder),
    gte: (key: string, value: string) => (filters.push((row) => String(row[key]) >= value), builder),
    lte: (key: string, value: string) => (filters.push((row) => String(row[key]) <= value), builder),
    insert: (row: Row) => {
      write = () => {
        rows(name).push({ imported: false, ...row });
        return { data: [], error: null };
      };
      return builder;
    },
    upsert: () => builder,
    update: (patch: Row) => {
      write = () => {
        for (const row of rows(name).filter((r) => filters.every((f) => f(r)))) Object.assign(row, patch);
        return { data: [], error: null };
      };
      return builder;
    },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return builder;
}

async function main() {
  let handler: (request: Request) => Promise<Response> = async () => new Response();
  Object.assign(globalThis, {
    Deno: { serve: (fn: typeof handler) => (handler = fn), env: { get: () => "test" } },
    fakeCreateClient: () => ({
      from: query,
      storage: { from: () => ({ upload: async (path: string) => (uploads.push(path), { error: null }), remove: async () => ({}) }) },
    }),
  });
  const directory = mkdtempSync(join(tmpdir(), "qg-ingest-"));
  const copy = join(directory, "ingest.mts");
  writeFileSync(
    copy,
    mirror.replace(/^import \{ createClient \}.*$/m, "const createClient = (globalThis as any).fakeCreateClient;"),
  );
  await import(pathToFileURL(copy).href);
  rmSync(directory, { recursive: true, force: true });

  const { createHash } = await import("node:crypto");
  const world = "11111111-1111-4111-8111-111111111111";
  for (const [token, agent] of [["token-grok-0000000000", grokBot], ["token-hector-00000000", hector]]) {
    rows("agent_tokens").push({ id: token, world_id: world, agent_id: agent, token_hash: createHash("sha256").update(token).digest("hex") });
    rows("agents").push({ id: agent, external_id: agent, world_id: world, active: true });
  }
  const call = async (body: unknown, token = "token-grok-0000000000") => {
    const response = await handler(
      new Request("http://localhost/ingest", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) }),
    );
    return { status: response.status, data: (await response.json()) as Record<string, number> };
  };

  const at = (minute: number) => `2026-12-30T09:${String(minute).padStart(2, "0")}:00.000Z`;
  // Déjà passés par le QG : un message de Léo et une réponse de l'agent.
  rows("agent_messages").push(
    { id: "n1", world_id: world, agent_id: hector, role: "user", content: "Depuis   le QG", source: "qg3d", created_at: at(0), imported: false },
    { id: "n2", world_id: world, agent_id: hector, role: "assistant", content: "Reçu", source: "ingest", created_at: at(1), imported: false },
  );
  const file = { name: "a.txt", mime: "text/plain", data_base64: "c2FsdXQ=" };
  const thread = {
    type: "chat_import",
    agent_id: hector,
    messages: [
      { external_key: "h1", side: "leo", body: "Depuis le QG", created_at: at(5) },
      { external_key: "h2", side: "agent", body: "Reçu", created_at: at(2) },
      { external_key: "h3", side: "leo", body: "Dans l'application", created_at: at(3) },
      { external_key: "h4", side: "agent", body: "Voici", created_at: at(4), attachments: [file] },
      { external_key: "h5", side: "agent", body: "Reçu", created_at: at(40) },
    ],
  };

  const refused = await call(thread, "token-hector-00000000");
  expect("un autre token est refusé", refused.status === 403 && rows("agent_messages").length === 2);

  const first = await call(thread);
  expect("premier import", first.status === 200 && first.data.inserted === 3 && first.data.skipped_duplicates === 2);
  expect("aucun leo_messages pour un agent", rows("leo_messages").length === 0);
  const h3 = rows("agent_messages").find((row) => row.external_key === "h3");
  expect("rôle, source et date d'origine", h3?.role === "user" && h3?.source === "import" && h3?.created_at === at(3) && h3?.imported === true);
  expect("pièce jointe enregistrée", uploads.length === 1 && rows("chat_attachments").length === 1);

  const again = await call(thread);
  expect("relance sans doublon", again.data.inserted === 0 && again.data.unchanged === 3 && again.data.skipped_duplicates === 2);
  expect("pièce jointe non doublée", uploads.length === 1 && rows("agent_messages").length === 5);

  const edited = await call({ ...thread, messages: [{ ...thread.messages[2], body: "Corrigé" }] });
  expect("texte modifié mis à jour", edited.data.updated === 1 && h3?.content === "Corrigé");

  const grokThread = {
    type: "chat_import",
    agent_id: grokBot,
    messages: [
      { external_key: "g1", side: "leo", body: "Bonjour", created_at: at(10) },
      { external_key: "g2", side: "agent", body: "Salut", created_at: at(11) },
    ],
  };
  const grok = await call(grokThread);
  const stored = rows("leo_messages");
  expect("fil Grok Bot", grok.data.inserted === 2 && stored[0].kind === "chat" && stored[1].kind === "grok_reply");
  expect("jamais à livrer", stored.every((row) => row.delivered_at && row.target === "grok-bot" && row.imported === true));
  expect("fil Grok Bot relancé", (await call(grokThread)).data.unchanged === 2 && rows("leo_messages").length === 2);
}

main()
  .catch((error) => failures.push(String(error)))
  .finally(() => {
    if (failures.length > 0) {
      console.error(`test:chat-import ${failures.length}/${checks} échecs :\n- ${failures.join("\n- ")}`);
      process.exit(1);
    }
    console.log(`test:chat-import ${checks} vérifications OK`);
  });
