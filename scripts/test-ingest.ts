import { validateIngestPayload } from "../src/lib/ingest-validate";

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

if (failures.length > 0) {
  console.error(JSON.stringify({ failures }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, checks: 7 }));
