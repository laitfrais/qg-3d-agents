import { lookFor } from "./avatar-looks";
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
  zoneId: ZoneId;
  deskSlot: string;
  status: AgentStateRecord["status"];
  summary: string;
};

const AGENT_SEEDS: AgentSeed[] = [
  { externalId: "atlas-lea", name: "Léa Marchand", roleLabel: "Lead Atlas", zoneId: "atlas", deskSlot: "atlas-01", status: "working", summary: "Finalise le parcours d'inscription du projet Atlas." },
  { externalId: "atlas-noah", name: "Noah Perrin", roleLabel: "Développeur", zoneId: "atlas", deskSlot: "atlas-02", status: "needs_input", summary: "Attend une validation sur le choix d'API de paiement." },
  { externalId: "atlas-ines", name: "Inès Caron", roleLabel: "Produit", zoneId: "atlas", deskSlot: "atlas-03", status: "working", summary: "Rédige les critères d'acceptation du sprint." },
  { externalId: "atlas-hugo", name: "Hugo Vidal", roleLabel: "Développeur", zoneId: "atlas", deskSlot: "atlas-04", status: "waiting_work", summary: "Disponible pour une nouvelle tâche Atlas." },
  { externalId: "atlas-chloe", name: "Chloé Renard", roleLabel: "QA", zoneId: "atlas", deskSlot: "atlas-05", status: "done", summary: "Campagne de tests du tunnel de commande terminée." },
  { externalId: "atlas-adam", name: "Adam Lopez", roleLabel: "Développeur", zoneId: "atlas", deskSlot: "atlas-06", status: "working", summary: "Corrige la file d'attente des notifications." },
  { externalId: "atlas-sarah", name: "Sarah Nguyen", roleLabel: "Design", zoneId: "atlas", deskSlot: "atlas-07", status: "on_break", summary: "Pause courte, revient sur la maquette mobile." },
  { externalId: "atlas-louis", name: "Louis Fabre", roleLabel: "Développeur", zoneId: "atlas", deskSlot: "atlas-08", status: "waiting_work", summary: "En attente d'un ticket priorisé." },

  { externalId: "borealis-camille", name: "Camille Roy", roleLabel: "Lead Boréalis", zoneId: "borealis", deskSlot: "borealis-01", status: "working", summary: "Coordonne la migration du catalogue Boréalis." },
  { externalId: "borealis-yanis", name: "Yanis Bertin", roleLabel: "Développeur", zoneId: "borealis", deskSlot: "borealis-02", status: "working", summary: "Branche le nouvel index de recherche." },
  { externalId: "borealis-emma", name: "Emma Colin", roleLabel: "Data", zoneId: "borealis", deskSlot: "borealis-03", status: "needs_input", summary: "Besoin d'un arbitrage sur la rétention des logs." },
  { externalId: "borealis-rayan", name: "Rayan Diallo", roleLabel: "Développeur", zoneId: "borealis", deskSlot: "borealis-04", status: "waiting_work", summary: "Prêt à prendre le prochain lot d'import." },
  { externalId: "borealis-julie", name: "Julie Mercier", roleLabel: "QA", zoneId: "borealis", deskSlot: "borealis-05", status: "working", summary: "Rejoue les scénarios de panier." },
  { externalId: "borealis-tom", name: "Tom Garcia", roleLabel: "Développeur", zoneId: "borealis", deskSlot: "borealis-06", status: "on_break", summary: "Pause café." },
  { externalId: "borealis-amina", name: "Amina Benali", roleLabel: "Produit", zoneId: "borealis", deskSlot: "borealis-07", status: "waiting_work", summary: "Disponible pour cadrer une demande." },
  { externalId: "borealis-paul", name: "Paul Henry", roleLabel: "Développeur", zoneId: "borealis", deskSlot: "borealis-08", status: "done", summary: "Correctif de pagination livré." },

  { externalId: "studio-manon", name: "Manon Petit", roleLabel: "Lead studio", zoneId: "studio", deskSlot: "studio-01", status: "working", summary: "Monte la vidéo de lancement de la semaine." },
  { externalId: "studio-elias", name: "Elias Roche", roleLabel: "Motion", zoneId: "studio", deskSlot: "studio-02", status: "working", summary: "Anime les transitions du générique." },
  { externalId: "studio-nina", name: "Nina Costa", roleLabel: "Rédaction", zoneId: "studio", deskSlot: "studio-03", status: "needs_input", summary: "Attend la relecture du script voix-off." },
  { externalId: "studio-sami", name: "Sami Leroy", roleLabel: "Son", zoneId: "studio", deskSlot: "studio-04", status: "waiting_work", summary: "Studio libre pour un mixage." },
  { externalId: "studio-zoe", name: "Zoé Blanc", roleLabel: "Illustration", zoneId: "studio", deskSlot: "studio-05", status: "working", summary: "Dessine les pictogrammes du kit média." },
  { externalId: "studio-mehdi", name: "Mehdi Aubert", roleLabel: "Montage", zoneId: "studio", deskSlot: "studio-06", status: "on_break", summary: "Pause, revient sur le dérush." },

  { externalId: "dir-claire", name: "Claire Dumont", roleLabel: "Direction", zoneId: "direction", deskSlot: "direction-01", status: "working", summary: "Prépare le point hebdomadaire." },
  { externalId: "dir-marc", name: "Marc Olivier", roleLabel: "Opérations", zoneId: "direction", deskSlot: "direction-02", status: "waiting_work", summary: "Suit les indicateurs d'exploitation." },
  { externalId: "dir-helene", name: "Hélène Girard", roleLabel: "Produit", zoneId: "direction", deskSlot: "direction-03", status: "working", summary: "Arbitre la feuille de route du trimestre." },

  { externalId: "admin-antoine", name: "Antoine Faure", roleLabel: "Admin", zoneId: "admin", deskSlot: "admin-01", status: "working", summary: "Met à jour le suivi des accès." },
  { externalId: "admin-lucie", name: "Lucie Morel", roleLabel: "RH", zoneId: "admin", deskSlot: "admin-02", status: "waiting_work", summary: "Disponible pour une question d'organisation." },
  { externalId: "admin-karim", name: "Karim Haddad", roleLabel: "Finance", zoneId: "admin", deskSlot: "admin-03", status: "done", summary: "Export mensuel des dépenses terminé." },

  { externalId: "acc-eva", name: "Eva Simon", roleLabel: "Accueil", zoneId: "reception", deskSlot: "reception-01", status: "working", summary: "Accueille les visiteurs et oriente les demandes." },
  { externalId: "acc-jules", name: "Jules Marin", roleLabel: "Accueil", zoneId: "reception", deskSlot: "reception-02", status: "waiting_work", summary: "Tient le standard de l'accueil." },

  { externalId: "ops-lina", name: "Lina Roussel", roleLabel: "Office manager", zoneId: "kitchen", deskSlot: "kitchen-01", status: "on_break", summary: "Organise le café de l'après-midi." },
  { externalId: "ops-victor", name: "Victor Noel", roleLabel: "Support studio", zoneId: "studio", deskSlot: "studio-07", status: "waiting_work", summary: "Prépare les exports pour le studio." },
  { externalId: "data-nora", name: "Nora Klein", roleLabel: "Data", zoneId: "borealis", deskSlot: "borealis-09", status: "working", summary: "Contrôle les tableaux de bord Boréalis." },
  { externalId: "infra-felix", name: "Félix André", roleLabel: "Infra", zoneId: "atlas", deskSlot: "atlas-09", status: "working", summary: "Surveille le déploiement de préproduction." },
  { externalId: "design-jade", name: "Jade Martin", roleLabel: "Design", zoneId: "studio", deskSlot: "studio-08", status: "waiting_work", summary: "Disponible pour une revue visuelle." },
  { externalId: "qa-omar", name: "Omar Saïd", roleLabel: "QA", zoneId: "atlas", deskSlot: "atlas-10", status: "needs_input", summary: "Attend la confirmation d'un cas limite." },
];

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

const agents: AgentRecord[] = AGENT_SEEDS.map((seed) => ({
  id: seed.externalId,
  externalId: seed.externalId,
  provider: "local",
  name: seed.name,
  roleLabel: seed.roleLabel,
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
  observedAt: isoMinutesAgo(seed.status === "done" ? 2 : 8 + index),
  expiresAt: null,
  seenAt: isoMinutesAgo(3),
}));

const messages: ChatMessage[] = [
  {
    id: "msg-noah-1",
    agentId: "atlas-noah",
    role: "assistant",
    content: "Je peux brancher **Stripe** ou **un prestataire local**. Tu préfères lequel pour le projet Atlas ?",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(12),
  },
  {
    id: "msg-emma-1",
    agentId: "borealis-emma",
    role: "assistant",
    content: "Les logs Boréalis grossissent vite. On garde **30 jours** ou **90 jours** ?",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(9),
  },
  {
    id: "msg-nina-1",
    agentId: "studio-nina",
    role: "assistant",
    content: "Voici le script voix-off :\n\n> Bienvenue au QG. Les agents avancent, et la cour reste ouverte.\n\nTu valides ce ton ?",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(6),
  },
  {
    id: "msg-omar-1",
    agentId: "qa-omar",
    role: "assistant",
    content: "Le cas limite du panier vide passe en local. Je le marque comme bloquant ?",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(4),
  },
  {
    id: "msg-lea-1",
    agentId: "atlas-lea",
    role: "assistant",
    content: "Le parcours d'inscription avance. Je te préviens dès que la recette est prête.",
    source: "seed",
    attachments: [],
    createdAt: isoMinutesAgo(20),
  },
];

const screens: ScreenRecord[] = [
  { id: "scr-kpi", title: "KPI direction", kind: "kpi", zoneId: "direction", liveKey: "kpi:direction", x: -8.6, y: 1.8, z: -20.28, rotY: 0, width: 2.4, height: 1.35 },
  { id: "scr-agenda", title: "Agenda réunion", kind: "agenda", zoneId: "meeting", liveKey: "agenda:main", x: 8.6, y: 1.8, z: -20.28, rotY: 0, width: 2.4, height: 1.35 },
  { id: "scr-board", title: "Classement Atlas", kind: "leaderboard", zoneId: "atlas", liveKey: "board:atlas", x: -26.78, y: 1.8, z: -12, rotY: Math.PI / 2, width: 2.2, height: 1.3 },
  { id: "scr-table", title: "Suivi admin", kind: "table", zoneId: "admin", liveKey: "table:admin", x: 0, y: 1.8, z: -20.28, rotY: 0, width: 2.4, height: 1.35 },
  { id: "scr-studio", title: "Planning studio", kind: "table", zoneId: "studio", liveKey: "table:studio", x: 26.78, y: 1.8, z: -10, rotY: -Math.PI / 2, width: 2.2, height: 1.3 },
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
      label: "Tâches dans les temps",
      delta: "+4",
    },
    "agenda:main": {
      title: "Agenda",
      items: [
        { time: "09:30", label: "Point Atlas" },
        { time: "11:00", label: "Revue studio" },
        { time: "14:00", label: "Comité produit" },
        { time: "16:30", label: "Clôture ops" },
      ],
    },
    "board:atlas": {
      title: "Classement Atlas",
      rows: [
        { name: "Léa", score: 18 },
        { name: "Adam", score: 15 },
        { name: "Inès", score: 14 },
        { name: "Chloé", score: 12 },
      ],
    },
    "table:admin": {
      title: "Suivi admin",
      columns: ["Dossier", "État"],
      rows: [
        ["Accès studio", "Ouvert"],
        ["Badges", "À jour"],
        ["Notes de frais", "3 en cours"],
      ],
    },
    "table:studio": {
      title: "Planning studio",
      columns: ["Créneau", "Sujet"],
      rows: [
        ["10:00", "Tournage kit"],
        ["13:30", "Mix voix"],
        ["15:00", "Export réseaux"],
      ],
    },
  },
  metricHistory: {
    "kpi:direction": history(82, 3),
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
