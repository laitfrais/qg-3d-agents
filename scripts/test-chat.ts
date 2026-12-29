import { readFileSync } from "node:fs";
import { cleanFileName, cleanMime, composeBody, storageName } from "../src/lib/chat";
import {
  canReadChatAttachments,
  validateChatAttachmentsGetPayload,
  validateChatReplyPayload,
  validateChatUploadPayload,
  validateGrokReplyPayload,
  validateIngestPayload,
} from "../src/lib/ingest-validate";

const uuid = "2e36ed18-c678-49af-abfd-0f3b8cd7c392";
const grokBot = "70db99e2-8381-45a5-8a2c-166aba0f54ec";
const hector = "e8647bea-acaa-48eb-b05f-8ce95ced5caa";
const failures: string[] = [];
let checks = 0;

function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

const file = { name: "note.txt", mime: "text/plain", data_base64: Buffer.from("salut").toString("base64") };
const reply = (extra: Record<string, unknown>) => validateChatReplyPayload({ type: "chat_reply", ...extra });

const textOnly = reply({ body: "Voici" });
expect("accepte un texte seul", textOnly.ok);
const withFile = reply({ attachments: [file] });
expect("accepte un fichier seul, taille exacte", withFile.ok && withFile.report.files[0].size === 5);
expect("accepte des identifiants déjà envoyés", reply({ attachment_ids: [uuid] }).ok);
expect("accepte durée et transcription", reply({ attachments: [file], duration_ms: 1200, transcript: "salut" }).ok);
expect("refuse un message vide", !reply({}).ok);
expect("refuse un champ inconnu", !reply({ body: "x", agent: uuid }).ok);
expect("refuse un champ inconnu dans un fichier", !reply({ attachments: [{ ...file, path: "/etc" }] }).ok);
expect("refuse un base64 invalide", !reply({ attachments: [{ ...file, data_base64: "pas du base64!" }] }).ok);
expect("refuse un fichier vide", !reply({ attachments: [{ ...file, data_base64: "" }] }).ok);
expect("refuse plus de 4 Mo en base64", !reply({ attachments: [{ ...file, data_base64: "A".repeat(5_600_000) }] }).ok);
expect("refuse plus de 10 fichiers", !reply({ attachments: Array(11).fill(file) }).ok);
expect("refuse un identifiant invalide", !reply({ attachment_ids: ["../x"] }).ok);
expect("refuse un identifiant répété", !reply({ attachment_ids: [uuid, uuid] }).ok);
expect("refuse une durée négative", !reply({ body: "x", duration_ms: -1 }).ok);
expect("refuse un corps trop long", !reply({ body: "x".repeat(4001) }).ok);
expect("refuse un corps non textuel", !reply({ body: 12, attachments: [file] }).ok);
expect("refuse une donnée sensible", !reply({ body: "IBAN FR7630006000011234567890189" }).ok);
expect("refuse une transcription sensible", !reply({ attachments: [file], transcript: "mot de passe 123" }).ok);
expect("chat_reply n'est pas un statut", validateIngestPayload({ type: "chat_reply", body: "x" }).ok === false);

const hostile = reply({ attachments: [{ ...file, name: "../../.env", mime: "TEXT/HTML; charset=x" }] });
expect("nettoie nom et type", hostile.ok && hostile.report.files[0].name === "env" && hostile.report.files[0].mime === "text/html");
expect("type inconnu en flux binaire", cleanMime("n'importe quoi") === "application/octet-stream");
expect("retire les paramètres du type", cleanMime("audio/webm;codecs=opus") === "audio/webm");
expect("retire les caractères de direction", cleanFileName("a\u202Egnp.exe") === "agnp.exe");
expect("garde l'extension en tronquant", cleanFileName("x".repeat(300) + ".pdf").endsWith(".pdf"));
expect("nom de stockage ASCII", storageName("Relevé été (1).pdf") === "Releve_ete_1_.pdf");
expect("transcription jointe au texte", composeBody("", ["bonjour"]) === "> Transcription vocale : bonjour");

const grok = (extra: Record<string, unknown>) => validateGrokReplyPayload({ type: "grok_reply", in_reply_to: uuid, ...extra });
expect("grok_reply avec fichier sans texte", grok({ attachments: [file] }).ok);
expect("grok_reply vide refusé", !grok({ body: "  " }).ok);
expect("grok_reply sans in_reply_to refusé", !validateGrokReplyPayload({ type: "grok_reply", body: "x" }).ok);

const upload = (extra: Record<string, unknown>) =>
  validateChatUploadPayload({ type: "chat_upload_url", name: "a.zip", mime: "application/zip", size: 10, ...extra });
expect("accepte une demande d'URL", upload({}).ok);
expect("accepte 25 Mo pile", upload({ size: 26214400 }).ok);
expect("refuse plus de 25 Mo", !upload({ size: 26214401 }).ok);
expect("refuse une taille nulle", !upload({ size: 0 }).ok);
expect("refuse une taille textuelle", !upload({ size: "10" }).ok);
expect("refuse un chemin imposé", !upload({ path: "x" }).ok);
expect("refuse un nom vide", !upload({ name: " " }).ok);

const get = (extra: Record<string, unknown>) => validateChatAttachmentsGetPayload({ type: "chat_attachments_get", ...extra });
expect("accepte un message_id", get({ message_id: uuid }).ok);
expect("refuse un message_id invalide", !get({ message_id: "1 or 1" }).ok);
expect("refuse un champ en trop", !get({ message_id: uuid, agent: uuid }).ok);
expect("Grok Bot lit les fichiers", canReadChatAttachments(grokBot));
expect("Hector lit les fichiers", canReadChatAttachments(hector));
expect("un autre agent ne les lit pas", !canReadChatAttachments(uuid));

// La fonction Deno recopie les règles : mêmes listes de clés et mêmes limites.
const mirror = readFileSync("supabase/functions/ingest/index.ts", "utf8");
const source = readFileSync("src/lib/ingest-validate.ts", "utf8");
const between = (text: string, start: string, end: string) => text.slice(text.indexOf(start), text.indexOf(end));
for (const [start, end] of [
  ["const CHAT_KEYS", "type ChatInlineFile"],
  ["function parseInlineFile", "function validateChatReplyPayload"],
]) {
  const expected = between(source, start, end).replace(/export /g, "").trim();
  const actual = between(mirror, start, end).replace(/export /g, "").trim();
  expect(`miroir ingest : ${start}`, expected.length > 0 && expected === actual);
}

if (failures.length > 0) {
  console.error(`test:chat ${failures.length}/${checks} échecs :\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`test:chat ${checks} vérifications OK`);
