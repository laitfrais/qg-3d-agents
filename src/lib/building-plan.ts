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

  wall("vilaoui-e", -5.2, -12.6, -5.2, -6.8),
  wall("vilaoui-s-a", -12.8, -6.8, -9.7, -6.8),
  wall("vilaoui-s-b", -8.1, -6.8, -5.2, -6.8),

  wall("bedrock-w", 5.2, -12.6, 5.2, -6.8),
  wall("bedrock-s-a", 5.2, -6.8, 8.1, -6.8),
  wall("bedrock-s-b", 9.7, -6.8, 12.8, -6.8),

  wall("dir-n-a", -12.8, -5.4, -9.7, -5.4),
  wall("dir-n-b", -8.1, -5.4, -5.2, -5.4),
  wall("dir-e-a", -5.2, -5.4, -5.2, -0.7),
  wall("dir-e-b", -5.2, 0.9, -5.2, 2.8),
  wall("dir-s-a", -12.8, 2.8, -9.7, 2.8),
  wall("dir-s-b", -8.1, 2.8, -5.2, 2.8),

  wall("leo-n", -5.2, -5.4, 5.2, -5.4),
  wall("leo-s-a", -5.2, 2.8, -2.2, 2.8),
  wall("leo-s-b", 2.2, 2.8, 5.2, 2.8),
  wall("leo-e-a", 5.2, -5.4, 5.2, -0.7),
  wall("leo-e-b", 5.2, 0.9, 5.2, 2.8),

  wall("java-n-a", 5.2, -5.4, 8.1, -5.4),
  wall("java-n-b", 9.7, -5.4, 12.8, -5.4),
  wall("java-s-a", 5.2, 2.8, 8.1, 2.8),
  wall("java-s-b", 9.7, 2.8, 12.8, 2.8),

  wall("recube-n-a", -9.2, 4.8, -1.1, 4.8),
  wall("recube-n-b", 1.1, 4.8, 9.2, 4.8),
  wall("recube-w", -9.2, 4.8, -9.2, 10.8),
  wall("recube-e", 9.2, 4.8, 9.2, 10.8),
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
  direction: { id: "direction", minX: -12.4, maxX: -5.4, minZ: -5.2, maxZ: 2.6 },
  vilaoui: { id: "vilaoui", minX: -12.4, maxX: -5.4, minZ: -12.2, maxZ: -7.0 },
  bedrock: { id: "bedrock", minX: 5.4, maxX: 12.4, minZ: -12.2, maxZ: -7.0 },
  palajava: { id: "palajava", minX: 5.4, maxX: 12.4, minZ: -5.2, maxZ: 2.6 },
  recube: { id: "recube", minX: -9.0, maxX: 9.0, minZ: 5.0, maxZ: 10.4 },
  corridor: { id: "corridor", minX: -12.4, maxX: 12.4, minZ: -6.6, maxZ: 4.6 },
};

export const ZONE_LABELS: Record<string, string> = {
  leo: "Bureau de Léo",
  direction: "Antichambre Direction",
  bedrock: "Salle Bedrock",
  palajava: "Salle PalaJava",
  recube: "Salle Recube",
  vilaoui: "Salle Vilaoui",
  corridor: "Couloir",
};

export const ZONE_FOCUS: Record<string, { x: number; z: number }> = {
  overview: { x: 0, z: 0 },
  leo: { x: 0, z: -0.4 },
  waiting: { x: 0, z: 7.6 },
  direction: { x: -8.8, z: -1.2 },
  vilaoui: { x: -8.8, z: -9.6 },
  bedrock: { x: 8.8, z: -9.6 },
  palajava: { x: 8.8, z: -1.2 },
  recube: { x: 0, z: 7.6 },
  corridor: { x: 0, z: 3.6 },
};

export const ROOM_KEYS: Record<string, string> = {
  "0": "overview",
  "1": "leo",
  "2": "direction",
  "3": "bedrock",
  "4": "palajava",
  "5": "recube",
  "6": "vilaoui",
};

export const ROOM_STYLE: Record<string, { floor: string; wall: string; accent: string; light: string }> = {
  leo: { floor: "#6b4a2e", wall: "#d8c3a4", accent: "#d6b25e", light: "#ffe2b0" },
  direction: { floor: "#2c3344", wall: "#e7e1d6", accent: "#94a3b8", light: "#dbe4f0" },
  vilaoui: { floor: "#1e1b4b", wall: "#312e81", accent: "#818cf8", light: "#c7d2fe" },
  bedrock: { floor: "#1a120e", wall: "#3f2414", accent: "#ff5c00", light: "#ffd7bf" },
  "bedrock-ng": { floor: "#16142e", wall: "#24214a", accent: "#6864ff", light: "#d9d7ff" },
  palajava: { floor: "#2a160c", wall: "#3f2414", accent: "#ff5c00", light: "#ffd7bf" },
  recube: { floor: "#2e1065", wall: "#4c1d95", accent: "#7c3aed", light: "#ddd6fe" },
  corridor: { floor: "#3a342c", wall: "#e7e1d6", accent: "#a8a29e", light: "#f5f5f4" },
};
