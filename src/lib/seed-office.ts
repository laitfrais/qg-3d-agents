import type { LeoMessage, ValidationItem } from "./types";

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export const SEED_VALIDATIONS: ValidationItem[] = [
  {
    id: "val-caroline-1",
    agentId: "0c082bc7-ce81-42f6-966f-d9c725349912",
    title: "Modèle de document interne",
    summary: "Version courte prête à relire. Le lien ouvre le brouillon.",
    link: "https://example.com/document-interne",
    kind: "document",
    status: "pending",
    leoComment: "",
    createdAt: isoMinutesAgo(14),
    decidedAt: null,
  },
  {
    id: "val-mathilde-1",
    agentId: "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93",
    title: "Jalon Paladium Bedrock",
    summary: "Le prochain jalon est prêt. Merci de valider le calendrier.",
    link: "https://example.com/jalon-paladium",
    kind: "autre",
    status: "pending",
    leoComment: "",
    createdAt: isoMinutesAgo(9),
    decidedAt: null,
  },
];

export const SEED_LEO_MESSAGES: LeoMessage[] = [];
