import { z } from "zod";

export const AGENT_STATUSES = [
  "waiting_work",
  "working",
  "on_break",
  "needs_input",
  "done",
  "idle",
  "offline",
  "error",
] as const;

export type AgentStatus = (typeof AGENT_STATUSES)[number];

export type DisplayStatus =
  | "needs_input"
  | "working"
  | "done"
  | "waiting_work"
  | "on_break"
  | "absent"
  | "error";

export const ZONE_IDS = [
  "leo",
  "waiting",
  "direction",
  "vilaoui",
  "bedrock",
  "palajava",
  "recube",
  "perso",
  "corridor",
] as const;

export type ZoneId = (typeof ZONE_IDS)[number];

export type HairStyle = "short" | "long" | "bun" | "curly" | "bald" | "mohawk" | "wavy" | "ponytail" | "slick" | "bob" | "afro";
export type BeardStyle = "none" | "stubble" | "full" | "goatee";
export type GlassesStyle = "none" | "round" | "square";
export type Headwear = "none" | "cap" | "beanie" | "headphones" | "beret";

export type AvatarLook = {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  beard: BeardStyle;
  glasses: GlassesStyle;
  headwear: Headwear;
  shirt: string;
  pants: string;
  shoes: string;
  accent: string;
  jacket?: string;
  inner?: string;
  tie?: string;
  temples?: string;
};

export type AgentRecord = {
  id: string;
  externalId: string;
  provider: string;
  name: string;
  roleLabel: string;
  shortRole: string;
  avatarUrl: string | null;
  zoneId: ZoneId;
  deskSlot: string;
  look: AvatarLook;
  hidden?: boolean;
};

export type AgentStateRecord = {
  agentId: string;
  status: AgentStatus;
  needsInput: boolean;
  summary: string;
  reason: string;
  source: string;
  link: string | null;
  question: string | null;
  observedAt: string;
  expiresAt: string | null;
  seenAt: string | null;
};

export type ChatAttachment = {
  url: string;
  name: string;
  mime: string;
};

export type ChatMessage = {
  id: string;
  agentId: string;
  role: "user" | "assistant";
  content: string;
  source: string;
  attachments: ChatAttachment[];
  createdAt: string;
};

export type ScreenKind = "kpi" | "agenda" | "leaderboard" | "table";

export type ScreenRecord = {
  id: string;
  title: string;
  kind: ScreenKind;
  zoneId: ZoneId;
  liveKey: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  width: number;
  height: number;
};

export type MetricPoint = {
  t: string;
  value: number;
};

export type LivePayload = Record<string, unknown>;

export type ActivityEvent = {
  id: string;
  agentId: string | null;
  kind: string;
  summary: string;
  status: string;
  link: string | null;
  occurredAt: string;
};

export type ValidationItem = {
  id: string;
  agentId: string;
  title: string;
  summary: string;
  link: string | null;
  kind: "mail" | "facture" | "document" | "autre";
  status: "pending" | "approved" | "rejected" | "changes_requested";
  leoComment: string;
  createdAt: string;
  decidedAt: string | null;
};

export type LeoMessage = {
  id: string;
  targetAgentId: string | null;
  target: string | null;
  kind: "answer" | "validation_decision" | "instruction" | "chat" | "grok_reply";
  /** Repris de l'application Grok Bot : jamais lu à voix haute. */
  imported?: boolean;
  relatedId: string | null;
  body: string;
  createdAt: string;
  deliveredAt: string | null;
};

export type TeamProject = "paladium-java" | "paladium-bedrock" | "ng-bedrock";

/** A real person of the team. A person on two projects appears twice. */
export type TeamMember = {
  handle: string;
  /** Empty when unknown: show the handle. */
  firstName: string;
  project: TeamProject;
  roomId: "palajava" | "bedrock" | "recube";
  role: string;
  skinUrl: string | null;
  skinModel: "classic" | "slim";
  currentWork: string;
  notionUrl: string | null;
  /** Never the reason of the absence. */
  absent: boolean;
  sortOrder: number;
};

export type WorldSeed = {
  schemaVersion: 1;
  worldId: string;
  name: string;
  agents: AgentRecord[];
  states: AgentStateRecord[];
  messages: ChatMessage[];
  screens: ScreenRecord[];
  liveData: Record<string, LivePayload>;
  metricHistory: Record<string, MetricPoint[]>;
};

export const worldLayoutSchema = z.object({
  schema_version: z.literal(1),
  building: z.object({
    width: z.number(),
    depth: z.number(),
  }),
  zones: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
    }),
  ),
  desks: z.array(
    z.object({
      id: z.string(),
      zone_id: z.string(),
    }),
  ),
  screens: z.array(
    z.object({
      title: z.string(),
    }),
  ),
});

export type WorldLayout = z.infer<typeof worldLayoutSchema>;

export const chatSendSchema = z.object({
  agentId: z.string().min(1),
  content: z.string().max(4000),
  attachments: z
    .array(
      z.object({
        url: z.string().url(),
        name: z.string().max(180),
        mime: z.string().max(80),
      }),
    )
    .max(5)
    .optional(),
});

export const peerSendSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  content: z.string().min(1).max(4000),
  hop: z.number().int().min(0).max(8).optional(),
  attachments: z
    .array(
      z.object({
        name: z.string(),
        path: z.string(),
      }),
    )
    .max(5)
    .optional(),
});
