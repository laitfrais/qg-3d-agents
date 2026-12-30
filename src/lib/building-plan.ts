export type WallSeg = {
  id: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  thickness: number;
  height: number;
  exterior: boolean;
};

export type Aabb = {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type WalkRect = {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export const BUILDING = {
  minX: -12.8,
  maxX: 12.8,
  minZ: -12.6,
  maxZ: 10.8,
  width: 25.6,
  depth: 23.4,
  wallH: 3.2,
  wallT: 0.3,
  courtyardMinX: -9.2,
  courtyardMaxX: 9.2,
  courtyardMinZ: -6.8,
  courtyardMaxZ: 10.8,
} as const;

export const NAV = {
  cell: 0.25,
  cols: 224,
  rows: 184,
  originX: -28,
  originZ: -23,
  margin: 0.27,
} as const;

const T = BUILDING.wallT;
const H = BUILDING.wallH;

function wall(
  id: string,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  exterior = false,
): WallSeg {
  return { id, ax, az, bx, bz, thickness: T, height: H, exterior };
}

/** Single source of truth for walls, first-person collisions, and navigation. */
export const WALLS: WallSeg[] = [
  wall("outer-n", -12.8, -12.6, 12.8, -12.6, true),
  wall("outer-w", -12.8, -12.6, -12.8, 10.8, true),
  wall("outer-e", 12.8, -12.6, 12.8, 10.8, true),
  wall("outer-s", -12.8, 10.8, 12.8, 10.8, true),

  // North side of the north corridor: PalaJava, Recube, Bedrock, one door each.
  wall("java-e", -5.2, -12.6, -5.2, -6.8),
  wall("java-s-a", -12.8, -6.8, -9.7, -6.8),
  wall("java-s-b", -8.1, -6.8, -5.2, -6.8),
  wall("recube-s-a", -5.2, -6.8, -0.9, -6.8),
  wall("recube-s-b", 0.9, -6.8, 5.2, -6.8),
  wall("bedrock-w", 5.2, -12.6, 5.2, -6.8),
  wall("bedrock-s-a", 5.2, -6.8, 8.1, -6.8),
  wall("bedrock-s-b", 9.7, -6.8, 12.8, -6.8),

  // Middle block. The side corridors (|x| > 10.8) link the north and central corridors.
  // West: Vie de Léo. Centre: Léo's office. East: Vilaoui.
  wall("perso-n", -10.8, -5.4, -5.2, -5.4),
  wall("perso-w", -10.8, -5.4, -10.8, 2.8),
  wall("perso-e-a", -5.2, -5.4, -5.2, -0.7),
  wall("perso-e-b", -5.2, 0.9, -5.2, 2.8),
  wall("perso-s-a", -10.8, 2.8, -8.8, 2.8),
  wall("perso-s-b", -7.2, 2.8, -5.2, 2.8),

  wall("leo-n", -5.2, -5.4, 5.2, -5.4),
  wall("leo-s-a", -5.2, 2.8, -2.2, 2.8),
  wall("leo-s-b", 2.2, 2.8, 5.2, 2.8),
  wall("leo-e-a", 5.2, -5.4, 5.2, -0.7),
  wall("leo-e-b", 5.2, 0.9, 5.2, 2.8),

  wall("vilaoui-n", 5.2, -5.4, 10.8, -5.4),
  wall("vilaoui-e", 10.8, -5.4, 10.8, 2.8),
  wall("vilaoui-s-a", 5.2, 2.8, 7.2, 2.8),
  wall("vilaoui-s-b", 8.8, 2.8, 10.8, 2.8),

  // South side of the central corridor: Cafétéria, Salle de réunion, Détente, one door each.
  wall("pause-n-a", -12.8, 4.8, -9.9, 4.8),
  wall("pause-n-b", -8.1, 4.8, -5.2, 4.8),
  wall("pause-e", -5.2, 4.8, -5.2, 10.8),
  wall("meeting-n-a", -5.2, 4.8, -1.1, 4.8),
  wall("meeting-n-b", 1.1, 4.8, 5.2, 4.8),
  wall("detente-w", 5.2, 4.8, 5.2, 10.8),
  wall("detente-n-a", 5.2, 4.8, 8.1, 4.8),
  wall("detente-n-b", 9.9, 4.8, 12.8, 4.8),
];

/** Every doorway: the gap left in `wall` and its neighbour. `alongZ` for side walls. */
export const DOORWAYS: Array<{ id: string; wall: string; x: number; z: number; width: number; rooms: [string, string]; alongZ?: boolean }> = [
  { id: "palajava", wall: "java-s-b", x: -8.9, z: -6.8, width: 1.6, rooms: ["palajava", "corridor"] },
  { id: "recube", wall: "recube-s-a", x: 0, z: -6.8, width: 1.8, rooms: ["recube", "corridor"] },
  { id: "bedrock", wall: "bedrock-s-a", x: 8.9, z: -6.8, width: 1.6, rooms: ["bedrock", "corridor"] },
  { id: "perso", wall: "perso-s-a", x: -8, z: 2.8, width: 1.6, rooms: ["perso", "corridor"] },
  { id: "leo", wall: "leo-s-a", x: 0, z: 2.8, width: 4.4, rooms: ["leo", "corridor"] },
  { id: "vilaoui", wall: "vilaoui-s-a", x: 8, z: 2.8, width: 1.6, rooms: ["vilaoui", "corridor"] },
  { id: "pause", wall: "pause-n-a", x: -9, z: 4.8, width: 1.8, rooms: ["pause", "corridor"] },
  { id: "meeting", wall: "meeting-n-a", x: 0, z: 4.8, width: 2.2, rooms: ["meeting", "corridor"] },
  { id: "detente", wall: "detente-n-a", x: 9, z: 4.8, width: 1.8, rooms: ["detente", "corridor"] },
  // Inner doors: Léo's office opens on both neighbouring rooms.
  { id: "leo-perso", wall: "perso-e-a", x: -5.2, z: 0.1, width: 1.6, rooms: ["leo", "perso"], alongZ: true },
  { id: "leo-vilaoui", wall: "leo-e-a", x: 5.2, z: 0.1, width: 1.6, rooms: ["leo", "vilaoui"], alongZ: true },
];

export const WALK_RECTS: WalkRect[] = [
  { id: "interior", minX: -12.4, maxX: 12.4, minZ: -12.2, maxZ: 10.4 },
];

export const ISLAND = {
  minX: -34,
  maxX: 34,
  minZ: -28,
  maxZ: 28,
};

export function wallAabb(segment: WallSeg): Aabb {
  const half = segment.thickness / 2;
  const minX = Math.min(segment.ax, segment.bx) - (segment.ax === segment.bx ? half : 0);
  const maxX = Math.max(segment.ax, segment.bx) + (segment.ax === segment.bx ? half : 0);
  const minZ = Math.min(segment.az, segment.bz) - (segment.az === segment.bz ? half : 0);
  const maxZ = Math.max(segment.az, segment.bz) + (segment.az === segment.bz ? half : 0);
  return { id: segment.id, minX, maxX, minZ, maxZ };
}

export const WALL_BOXES: Aabb[] = WALLS.map(wallAabb);

export function pointInAabb(x: number, z: number, box: Aabb, pad = 0): boolean {
  return x >= box.minX - pad && x <= box.maxX + pad && z >= box.minZ - pad && z <= box.maxZ + pad;
}

export function pointWalkableBase(x: number, z: number): boolean {
  return WALK_RECTS.some(
    (rect) => x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ,
  );
}

export const ZONE_BOUNDS: Record<string, WalkRect> = {
  leo: { id: "leo", minX: -5.0, maxX: 5.0, minZ: -5.2, maxZ: 2.6 },
  waiting: { id: "waiting", minX: -3.0, maxX: 3.0, minZ: 1.3, maxZ: 2.5 },
  vilaoui: { id: "vilaoui", minX: 5.35, maxX: 10.65, minZ: -5.2, maxZ: 2.6 },
  bedrock: { id: "bedrock", minX: 5.4, maxX: 12.4, minZ: -12.2, maxZ: -7.0 },
  palajava: { id: "palajava", minX: -12.4, maxX: -5.4, minZ: -12.2, maxZ: -7.0 },
  recube: { id: "recube", minX: -5.0, maxX: 5.0, minZ: -12.4, maxZ: -7.0 },
  detente: { id: "detente", minX: 5.4, maxX: 12.4, minZ: 5.0, maxZ: 10.4 },
  pause: { id: "pause", minX: -12.6, maxX: -5.4, minZ: 5.0, maxZ: 10.6 },
  perso: { id: "perso", minX: -10.65, maxX: -5.35, minZ: -5.2, maxZ: 2.6 },
  meeting: { id: "meeting", minX: -5.0, maxX: 5.0, minZ: 5.0, maxZ: 10.6 },
  corridor: { id: "corridor", minX: -12.4, maxX: 12.4, minZ: -6.6, maxZ: 4.6 },
};

export const ZONE_LABELS: Record<string, string> = {
  leo: "Bureau de Léo",
  bedrock: "Salle Bedrock",
  palajava: "Salle PalaJava",
  recube: "Salle Recube",
  vilaoui: "Salle Vilaoui",
  perso: "Vie de Léo",
  detente: "Salle Détente",
  pause: "Cafétéria",
  meeting: "Salle de réunion",
  corridor: "Couloir",
};

export const ZONE_FOCUS: Record<string, { x: number; z: number }> = {
  overview: { x: 0, z: 0 },
  leo: { x: 0, z: -0.4 },
  waiting: { x: 0, z: 7.6 },
  vilaoui: { x: 8, z: -1.2 },
  bedrock: { x: 8.8, z: -9.6 },
  palajava: { x: -8.8, z: -9.6 },
  recube: { x: 0, z: -9.6 },
  perso: { x: -8, z: -1.2 },
  meeting: { x: 0, z: 7.8 },
  detente: { x: 9, z: 7.8 },
  pause: { x: -9, z: 7.8 },
  corridor: { x: 0, z: 3.6 },
};

export const ROOM_KEYS: Record<string, string> = {
  "0": "overview",
  "1": "leo",
  "2": "bedrock",
  "3": "palajava",
  "4": "recube",
  "5": "vilaoui",
  "6": "perso",
  "7": "meeting",
};

export const ROOM_STYLE: Record<string, { floor: string; wall: string; accent: string; light: string }> = {
  leo: { floor: "#6b4a2e", wall: "#d8c3a4", accent: "#d6b25e", light: "#ffe2b0" },
  vilaoui: { floor: "#1e1b4b", wall: "#312e81", accent: "#818cf8", light: "#c7d2fe" },
  bedrock: { floor: "#1a120e", wall: "#3f2414", accent: "#ff5c00", light: "#ffd7bf" },
  "bedrock-ng": { floor: "#16142e", wall: "#24214a", accent: "#6864ff", light: "#d9d7ff" },
  palajava: { floor: "#2a160c", wall: "#3f2414", accent: "#ff5c00", light: "#ffd7bf" },
  recube: { floor: "#2e1065", wall: "#4c1d95", accent: "#7c3aed", light: "#ddd6fe" },
  perso: { floor: "#8a5a38", wall: "#e8b98a", accent: "#e07a5f", light: "#ffc98a" },
  detente: { floor: "#24433f", wall: "#cfe0d8", accent: "#6aa397", light: "#d8f0e6" },
  pause: { floor: "#6d6457", wall: "#e9dcc4", accent: "#c98b5a", light: "#ffe0b8" },
  meeting: { floor: "#2c3344", wall: "#e7e1d6", accent: "#94a3b8", light: "#dbe4f0" },
  corridor: { floor: "#3a342c", wall: "#e7e1d6", accent: "#a8a29e", light: "#f5f5f4" },
};
