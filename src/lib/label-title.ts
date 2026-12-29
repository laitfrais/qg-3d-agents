const MAX_LENGTH = 30;

const LEAD_INS = [
  /^attends? (ta|votre) (validation|retour|réponse|avis|accord)( (sur|pour|de|à propos de))?\s+/i,
  /^(prépare|met à jour|avance sur|travaille sur|suit|a clos|disponible pour)\s+/i,
  /^((le|la|les|un|une|des|du) |l['’])/i,
  /^prochaine? /i,
];

/** A few words naming the subject, out of a status summary or a question. */
export function shortSubject(text: string | null | undefined): string {
  let title = (text ?? "").replace(/\s+/g, " ").trim();
  for (const pattern of LEAD_INS) title = title.replace(pattern, "");
  title = title.split(/[.;:!?](?:\s|$)/)[0].trim();
  if (title.length > MAX_LENGTH) {
    const clause = title.split(/,| et /)[0];
    if (clause.length >= 10) title = clause;
  }
  if (title.length > MAX_LENGTH) {
    const cut = title.slice(0, MAX_LENGTH);
    const space = cut.lastIndexOf(" ");
    title = `${cut.slice(0, space > 12 ? space : MAX_LENGTH - 1).trim()}…`;
  }
  return title ? title[0].toUpperCase() + title.slice(1) : "";
}
