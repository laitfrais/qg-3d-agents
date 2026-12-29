import { validateGrokReplyPayload, validateIngestPayload, validateValidationPayload } from "../src/lib/ingest-validate";

const agent = "2e36ed18-c678-49af-abfd-0f3b8cd7c392";
const failures: string[] = [];

function expect(name: string, ok: boolean) {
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

if (failures.length > 0) {
  console.error(JSON.stringify({ failures }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, checks: 12 }));
