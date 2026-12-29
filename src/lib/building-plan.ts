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
  minX: -27,
  maxX: 27,
  minZ: -20.5,
  maxZ: 20.5,
  width: 54,
  depth: 41,
  wallH: 3.2,
  wallT: 0.3,
  courtyardMinX: -13,
  courtyardMaxX: 13,
  courtyardMinZ: -8.5,
  courtyardMaxZ: 20.5,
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
  wall("outer-n", -27, -20.5, 27, -20.5, true),
  wall("outer-w", -27, -20.5, -27, 20.5, true),
  wall("outer-e", 27, -20.5, 27, 20.5, true),
  wall("outer-s", -27, 20.5, 27, 20.5, true),

  wall("vilaoui-e", -8.3, -20.5, -8.3, -8.5),
  wall("vilaoui-s-a", -27, -8.5, -19.2, -8.5),
  wall("vilaoui-s-b", -17.2, -8.5, -8.3, -8.5),

  wall("bedrock-w", 8.3, -20.5, 8.3, -8.5),
  wall("bedrock-s-a", 8.3, -8.5, 16.2, -8.5),
  wall("bedrock-s-b", 18.2, -8.5, 27, -8.5),

  wall("dir-n-a", -27, -5.5, -19.2, -5.5),
  wall("dir-n-b", -17.2, -5.5, -5.4, -5.5),
  wall("dir-e-a", -5.4, -5.5, -5.4, -0.7),
  wall("dir-e-b", -5.4, 0.9, -5.4, 5.5),
  wall("dir-s-a", -27, 5.5, -19.2, 5.5),
  wall("dir-s-b", -17.2, 5.5, -5.4, 5.5),

  wall("leo-back", -5.4, -5.5, 5.4, -5.5),
  wall("leo-n", -5.4, -4.2, 5.4, -4.2),
  wall("leo-s-a", -5.4, 3.2, -2.35, 3.2),
  wall("leo-s-b", 2.35, 3.2, 5.4, 3.2),
  wall("leo-e-a", 5.4, -5.5, 5.4, -0.7),
  wall("leo-e-b", 5.4, 0.9, 5.4, 5.5),

  wall("java-n-a", 5.4, -5.5, 16.2, -5.5),
  wall("java-n-b", 18.2, -5.5, 27, -5.5),
  wall("java-s-a", 5.4, 5.5, 16.2, 5.5),
  wall("java-s-b", 18.2, 5.5, 27, 5.5),

  wall("recube-n-a", -18, 11.1, -1.1, 11.1),
  wall("recube-n-b", 1.1, 11.1, 18, 11.1),
  wall("recube-w", -18, 11.1, -18, 20.5),
  wall("recube-e", 18, 11.1, 18, 20.5),
];

export const WALK_RECTS: WalkRect[] = [
  { id: "interior", minX: -26.6, maxX: 26.6, minZ: -20.1, maxZ: 20.1 },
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
  leo: { id: "leo", minX: -5.2, maxX: 5.2, minZ: -4.0, maxZ: 3.0 },
  waiting: { id: "waiting", minX: -3.2, maxX: 3.2, minZ: 1.5, maxZ: 2.8 },
  direction: { id: "direction", minX: -26.6, maxX: -5.6, minZ: -5.3, maxZ: 5.3 },
  vilaoui: { id: "vilaoui", minX: -26.6, maxX: -8.5, minZ: -20.1, maxZ: -8.7 },
  bedrock: { id: "bedrock", minX: 8.5, maxX: 26.6, minZ: -20.1, maxZ: -8.7 },
  palajava: { id: "palajava", minX: 5.6, maxX: 26.6, minZ: -5.3, maxZ: 5.3 },
  recube: { id: "recube", minX: -17.8, maxX: 17.8, minZ: 11.3, maxZ: 20.1 },
  corridor: { id: "corridor", minX: -26.6, maxX: 26.6, minZ: -8.3, maxZ: 10.9 },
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
  direction: { x: -17.2, z: 0 },
  vilaoui: { x: -17.4, z: -14.2 },
  bedrock: { x: 17.4, z: -14.2 },
  palajava: { x: 17.4, z: 0 },
  recube: { x: 0, z: 15.6 },
  corridor: { x: 0, z: 8 },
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
