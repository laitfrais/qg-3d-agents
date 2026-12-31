import { lookFor } from "./avatar-looks";
import { AVATAR_PUBLIC_BASE } from "./ids";
import { DESKS } from "./office-plan";
import type {
  AgentRecord,
  AgentStateRecord,
  ChatMessage,
  ScreenRecord,
  WorldSeed,
  ZoneId,
} from "./types";

type AgentSeed = {
  externalId: string;
  name: string;
  roleLabel: string;
  shortRole: string;
  zoneId: ZoneId;
  deskSlot: string;
  status: AgentStateRecord["status"];
  summary: string;
};

const AGENT_SEEDS: AgentSeed[] = [
  {
    externalId: "2e36ed18-c678-49af-abfd-0f3b8cd7c392",
    name: "Bertrand",
    roleLabel: "Chef de cabinet : brief du matin, priorités, coordination des agents",
    shortRole: "Chef de cab",
    zoneId: "direction",
    deskSlot: "direction-01",
    status: "working",
    summary: "Prépare le brief du matin et aligne les priorités.",
  },
  {
    externalId: "e8647bea-acaa-48eb-b05f-8ce95ced5caa",
    name: "Hector",
    roleLabel: "Mails, Slack et agenda, préparation des réunions, revue de la semaine",
    shortRole: "Assistant",
    zoneId: "leo",
    deskSlot: "leo-hector",
    status: "waiting_work",
    summary: "Disponible pour caler l'agenda et préparer une réunion.",
  },
  {
    externalId: "dba180a7-e6d8-4653-b740-e148a96ecdfe",
    name: "Sylvie",
    roleLabel: "Comptabilité Vilaoui",
    shortRole: "Compta",
    zoneId: "vilaoui",
    deskSlot: "vilaoui-04",
    status: "working",
    summary: "Met à jour la synthèse comptable du mois.",
  },
  {
    externalId: "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e",
    name: "Guèze",
    roleLabel: "Enseignement : supports, TP, QCM, grilles, suivi des rendus",
    shortRole: "Pédago",
    zoneId: "vilaoui",
    deskSlot: "vilaoui-01",
    status: "working",
    summary: "Prépare les supports et la grille du prochain TP.",
  },
  {
    externalId: "0c082bc7-ce81-42f6-966f-d9c725349912",
    name: "Caroline",
    roleLabel: "Juridique et administratif",
    shortRole: "Juridique",
    zoneId: "vilaoui",
    deskSlot: "vilaoui-02",
    status: "needs_input",
    summary: "Attend ta validation sur un modèle de document interne.",
  },
  {
    externalId: "a853968a-5872-4e92-9c78-7a6941aff3dc",
    name: "Adèle",
    roleLabel: "Dev et produit : outils internes, QG, edtech",
    shortRole: "Dev",
    zoneId: "vilaoui",
    deskSlot: "vilaoui-03",
    status: "working",
    summary: "Avance sur les outils internes du QG.",
  },
  {
    externalId: "5a8272ec-a110-40c8-af76-9085e0e711ec",
    name: "Olivia",
    roleLabel: "Retours joueurs et data : irritants, demandes, KPI, écrans muraux",
    shortRole: "Data",
    zoneId: "recube",
    deskSlot: "recube-ops-01",
    status: "working",
    summary: "Met à jour les retours joueurs et les écrans muraux.",
  },
  {
    externalId: "db0ed474-4b3e-4228-961a-93062a72d4d1",
    name: "Rémi",
    roleLabel: "Suivi des prestataires",
    shortRole: "Presta",
    zoneId: "recube",
    deskSlot: "recube-ops-02",
    status: "waiting_work",
    summary: "Disponible pour un point prestataire.",
  },
  {
    externalId: "b4ecf59a-3bd5-469e-bff9-ad1b8f9d4167",
    name: "Yannick · Support",
    roleLabel: "Support Paladium",
    shortRole: "Support Pala",
    zoneId: "recube",
    deskSlot: "recube-support-01",
    status: "waiting_work",
    summary: "En attente de travail.",
  },
  {
    externalId: "4776e284-f119-41bb-905c-1abb85c0f591",
    name: "Bob · Support",
    roleLabel: "Support NationsGlory",
    shortRole: "Support NG",
    zoneId: "recube",
    deskSlot: "recube-support-02",
    status: "waiting_work",
    summary: "En attente de travail.",
  },
  {
    externalId: "e5e6ef64-7976-4b58-9c75-ecc9ea077e87",
    name: "Julien",
    roleLabel: "Chef de projet NationsGlory Bedrock",
    shortRole: "CP NGBedrock",
    zoneId: "bedrock",
    deskSlot: "bedrock-ng-01",
    status: "working",
    summary: "Suit le lot NationsGlory Bedrock.",
  },
  {
    externalId: "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93",
    name: "Mathilde",
    roleLabel: "Cheffe de projet Paladium Bedrock",
    shortRole: "CP PalaBedrock",
    zoneId: "bedrock",
    deskSlot: "bedrock-pb-01",
    status: "needs_input",
    summary: "Attend ta validation sur le prochain jalon Paladium Bedrock.",
  },
  {
    externalId: "8b636d3c-aa2f-45f0-8b7f-85970a260710",
    name: "Thomas",
    roleLabel: "Chef de projet Paladium Java",
    shortRole: "CP PalaJava",
    zoneId: "palajava",
    deskSlot: "palajava-01",
    status: "done",
    summary: "A clos le point Paladium Java.",
  },
  {
    externalId: "61c2659b-3761-40bf-b391-7b3a508a0464",
    name: "Margot",
    roleLabel: "Gestionnaire finances perso : budget, dépenses, trésorerie, épargne, abonnements, coloc (finances)",
    shortRole: "VP Finance",
    zoneId: "perso",
    deskSlot: "perso-01",
    status: "working",
    summary: "Fait le point sur le budget du mois.",
  },
  {
    externalId: "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d",
    name: "Camille",
    roleLabel: "Gestionnaire vie sociale : amis et famille, créneaux, anniversaires, sorties, billets de train",
    shortRole: "VP Social",
    zoneId: "perso",
    deskSlot: "perso-02",
    status: "working",
    summary: "Cherche un créneau pour le prochain dîner entre amis.",
  },
  {
    externalId: "a7e40237-ff7e-4879-b78b-e1350e4fd5c2",
    name: "Antoine",
    roleLabel: "Gestionnaire administratif perso : appartement, assurances, démarches, échéances, coloc",
    shortRole: "VP Admin",
    zoneId: "perso",
    deskSlot: "perso-03",
    status: "working",
    summary: "Vérifie les échéances d'assurance de l'appartement.",
  },
  {
    externalId: "80138ca8-e7ef-4af0-ac84-3d5316369961",
    name: "Hugo",
    roleLabel: "Coach bien-être : sport, alimentation, sommeil, skincare",
    shortRole: "VP Bien-être",
    zoneId: "perso",
    deskSlot: "perso-04",
    status: "working",
    summary: "Prépare le programme sport de la semaine.",
  },
];

const AVATAR_FILE: Record<string, string> = {
  Bertrand: "bertrand",
  Hector: "hector",
  Sylvie: "sylvie",
  Guèze: "gueze",
  Caroline: "caroline",
  Adèle: "adele",
  Olivia: "olivia",
  Rémi: "remi",
  Julien: "julien",
  Mathilde: "mathilde",
  Thomas: "thomas",
  Margot: "margot",
  Camille: "camille",
  Antoine: "antoine",
  Hugo: "hugo",
  "Yannick · Support": "yannick",
  "Bob · Support": "bob",
};

export function avatarUrlFor(name: string): string | null {
  const file = AVATAR_FILE[name];
  if (!file) return null;
  return `${AVATAR_PUBLIC_BASE}/${file}.png`;
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

const agents: AgentRecord[] = AGENT_SEEDS.map((seed) => ({
  id: seed.externalId,
  externalId: seed.externalId,
  provider: "grok-bot",
  name: seed.name,
  roleLabel: seed.roleLabel,
  shortRole: seed.shortRole,
  avatarUrl: avatarUrlFor(seed.name),
  zoneId: seed.zoneId,
  deskSlot: seed.deskSlot,
  look: lookFor(seed.externalId),
}));

const states: AgentStateRecord[] = AGENT_SEEDS.map((seed, index) => ({
  agentId: seed.externalId,
  status: seed.status,
  needsInput: seed.status === "needs_input",
  summary: seed.summary,
  reason: seed.status === "needs_input" ? "validation" : "",
  source: "seed",
  link: null,
  question: seed.status === "needs_input" ? seed.summary : null,
  observedAt: isoMinutesAgo(seed.status === "done" ? 2 : 8 + index),
  expiresAt: null,
  seenAt: isoMinutesAgo(3),
}));

const messages: ChatMessage[] = [
  {
    id: "msg-caroline-1",
    agentId: "0c082bc7-ce81-42f6-966f-d9c725349912",
    role: "assistant",
    content: "Le modèle de document interne est prêt. Tu valides la version courte ou la version complète ?",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(11),
  },
  {
    id: "msg-olivia-1",
    agentId: "5a8272ec-a110-40c8-af76-9085e0e711ec",
    role: "assistant",
    content: "Les retours joueurs et les KPI sont à jour. Je les affiche sur l'écran Recube.",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(7),
  },
  {
    id: "msg-bertrand-1",
    agentId: "2e36ed18-c678-49af-abfd-0f3b8cd7c392",
    role: "assistant",
    content: "Le brief du matin est en cours. Je te préviens dès que les priorités sont alignées.",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(18),
  },
  {
    id: "msg-adele-1",
    agentId: "a853968a-5872-4e92-9c78-7a6941aff3dc",
    role: "assistant",
    content: "Le QG affiche maintenant l'équipe réelle. Je peux enchaîner sur le prochain outil interne.",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(15),
  },
];

const screens: ScreenRecord[] = [
  { id: "scr-kpi", title: "KPI direction", kind: "kpi", zoneId: "leo", liveKey: "kpi:direction", x: 2.6, y: 1.85, z: -5.22, rotY: 0, width: 1.8, height: 1.0 },
  { id: "scr-agenda", title: "Agenda", kind: "agenda", zoneId: "direction", liveKey: "agenda:main", x: -5.02, y: 1.8, z: 7.8, rotY: Math.PI / 2, width: 2.0, height: 1.1 },
  { id: "scr-board", title: "Suivi Vilaoui", kind: "table", zoneId: "vilaoui", liveKey: "table:vilaoui", x: 10.55, y: 1.8, z: -2.6, rotY: -Math.PI / 2, width: 2.0, height: 1.2 },
  { id: "scr-bedrock", title: "Projets Bedrock", kind: "table", zoneId: "bedrock", liveKey: "table:direction", x: 12.55, y: 1.8, z: -9.7, rotY: -Math.PI / 2, width: 2.0, height: 1.2 },
  { id: "scr-recube", title: "KPI Recube", kind: "kpi", zoneId: "recube", liveKey: "kpi:recube", x: 0, y: 1.8, z: -12.35, rotY: 0, width: 2.4, height: 1.25 },
];

function history(base: number, drift: number): { t: string; value: number }[] {
  return Array.from({ length: 12 }, (_, index) => ({
    t: isoMinutesAgo((11 - index) * 30),
    value: Math.round((base + Math.sin(index / 2) * drift + index * 0.4) * 10) / 10,
  }));
}

export const SEED_WORLD: WorldSeed = {
  schemaVersion: 1,
  worldId: "local-demo",
  name: "QG 3D des agents IA",
  agents,
  states,
  messages,
  screens,
  liveData: {
    "kpi:direction": {
      title: "KPI direction",
      value: 86,
      unit: "%",
      label: "Priorités dans les temps",
      delta: "+4",
    },
    "kpi:recube": {
      title: "KPI Recube",
      value: 72,
      unit: "%",
      label: "Sorties dans les temps",
      delta: "+2",
    },
    "agenda:main": {
      title: "Agenda",
      items: [
        { time: "09:30", label: "Brief direction" },
        { time: "11:00", label: "Point Vilaoui" },
        { time: "14:00", label: "Suivi Recube" },
        { time: "16:30", label: "Revue de semaine" },
      ],
    },
    "table:vilaoui": {
      title: "Suivi Vilaoui",
      columns: ["Sujet", "État"],
      rows: [
        ["Supports TP", "En cours"],
        ["Document interne", "À valider"],
        ["Outils QG", "En cours"],
      ],
    },
    "table:direction": {
      title: "Priorités",
      columns: ["Sujet", "État"],
      rows: [
        ["Brief du matin", "En cours"],
        ["Agenda", "Disponible"],
        ["Synthèse comptable", "En cours"],
      ],
    },
  },
  metricHistory: {
    "kpi:direction": history(82, 3),
    "kpi:recube": history(70, 4),
  },
};

export const SEED_DESK_IDS = new Set(DESKS.map((desk) => desk.id));

export function seedLayoutCoverage() {
  return {
    desks: DESKS.map((desk) => desk.id),
    zones: [...new Set(DESKS.map((desk) => desk.zoneId))],
    screens: screens.map((screen) => screen.title),
  };
}
