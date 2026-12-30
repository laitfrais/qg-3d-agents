/** Spoken-only introduction: « Olivia, Data. » before what the agent says. */

import type { AgentRecord } from "./types";

type Speaker = Pick<AgentRecord, "name" | "shortRole" | "roleLabel">;

/** Short roles are screen abbreviations: these are the words to say instead. */
const WORDS: Record<string, string | [male: string, female: string]> = {
  CP: ["Chef de projet", "Cheffe de projet"],
  VP: "", // « vie perso », the team name: only the area is said
  Chef: ["Chef", "Cheffe"],
  cab: "cabinet",
  Compta: "Comptabilité",
  Pédago: "Pédagogie",
  Presta: "Prestataires",
  Dev: "Développement",
  Admin: "Administratif",
  PalaJava: "Paladium Java",
  PalaBedrock: "Paladium Bedrock",
  NGBedrock: "NationsGlory Bedrock",
};

/** The role as shown in the QG (see agentDisplayName), before the long description. */
function shownRole(speaker: Speaker): string {
  return speaker.shortRole.trim() || speaker.roleLabel.split(":")[0].trim();
}

export function spokenRole(role: string, female: boolean): string {
  return role
    .trim()
    .split(/\s+/)
    .map((word) => {
      const said = Object.hasOwn(WORDS, word) ? WORDS[word] : word;
      return typeof said === "string" ? said : said[female ? 1 : 0];
    })
    .filter(Boolean)
    .join(" ");
}

function escape(text: string): string {
  return text.normalize("NFC").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
}

/** An intro already written at the start of a message, abbreviated or not. */
function writtenIntro(name: string, roles: string[]): RegExp {
  // The punctuation after it is what tells an intro from « Olivia, data manquante ».
  const end = "[\\s*_\\])]*(?:(?:[.!?:;,…\\u2013\\u2014]|\\s-(?=\\s))(?=[\\s*_]|$)[\\s*_]*|$)";
  const role = roles.length > 0 ? `\\s*[,:·|(\\u2013\\u2014-]\\s*(?:${roles.map(escape).join("|")})` : "";
  return new RegExp(`^[\\s*_\\[(]*${escape(name)}${role}${end}`, "iu");
}

/** `speaker` without a role (Grok Bot) only says its name. */
export function withSpokenIntro(text: string, speaker: Speaker, female = false): string {
  const name = speaker.name.trim();
  const shown = shownRole(speaker);
  const said = spokenRole(shown, female);
  const intro = said ? `${name}, ${said}.` : `${name}.`;
  const roles = shown ? [...new Set([shown, said, spokenRole(shown, !female)])] : [];
  // Whatever form is already there is replaced, so it is heard once and pronounceable.
  const written = writtenIntro(name, roles);
  let body = text.normalize("NFC").trim();
  while (written.test(body)) body = body.replace(written, "");
  return body ? `${intro} ${body}` : intro;
}
