/* Équipe de démonstration : pseudos et prénoms inventés, aucun skin réel. */

import type { TeamMember } from "./types";

function demo(
  sortOrder: number,
  handle: string,
  firstName: string,
  project: TeamMember["project"],
  role: string,
  currentWork: string,
  absent = false,
): TeamMember {
  return {
    handle,
    firstName,
    project,
    roomId: project === "paladium-java" ? "palajava" : "bedrock",
    role,
    skinUrl: null,
    skinModel: "classic",
    currentWork,
    notionUrl: null,
    absent,
    sortOrder,
  };
}

export const SEED_TEAM: TeamMember[] = [
  demo(1, "DevJava_1", "Alix", "paladium-java", "Dev Java", "Exemple : système de quêtes"),
  demo(2, "DevJava_2", "Noa", "paladium-java", "Dev Java", "Exemple : correctifs du lanceur", true),
  demo(3, "Com_Multi", "Sacha", "paladium-java", "Communication", "Exemple : annonce de mise à jour Java"),
  demo(4, "DevBedrock_1", "Lou", "paladium-bedrock", "Dev Bedrock", "Exemple : nouveaux blocs"),
  demo(5, "Com_Multi", "Sacha", "paladium-bedrock", "Communication", "Exemple : bande-annonce Bedrock"),
  demo(6, "DevNGBE_1", "Charlie", "ng-bedrock", "Dev Bedrock", "Exemple : interface des pays"),
];
