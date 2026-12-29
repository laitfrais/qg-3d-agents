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
  wall("outer-s-w-a", -27, 20.5, -20.9, 20.5, true),
  wall("outer-s-w-b", -19.1, 20.5, -13, 20.5, true),
  wall("outer-s-e", 13, 20.5, 27, 20.5, true),

  wall("inner-w-a", -13, -8.5, -13, -3.0),
  wall("inner-w-b", -13, -1.2, -13, 6.8),
  wall("inner-w-c", -13, 8.6, -13, 20.5),
  wall("inner-e-a", 13, -8.5, 13, -3.0),
  wall("inner-e-b", 13, -1.2, 13, 6.8),
  wall("inner-e-c", 13, 8.6, 13, 20.5),
  wall("inner-n-a", -13, -8.5, -1.0, -8.5),
  wall("inner-n-b", 1.0, -8.5, 13, -8.5),

  wall("west-split-a", -27, -4, -20.9, -4),
  wall("west-split-b", -19.1, -4, -13, -4),
  wall("west-recep-a", -27, 11, -20.9, 11),
  wall("west-recep-b", -19.1, 11, -13, 11),
  wall("east-split-a", 13, 1, 19.1, 1),
  wall("east-split-b", 20.9, 1, 27, 1),

  wall("north-dir-a", -4.5, -20.5, -4.5, -15.4),
  wall("north-dir-b", -4.5, -13.6, -4.5, -8.5),
  wall("north-meet-a", 4.5, -20.5, 4.5, -15.4),
  wall("north-meet-b", 4.5, -13.6, 4.5, -8.5),

  wall("join-w-a", -13, -20.5, -13, -16.2),
  wall("join-w-b", -13, -13.8, -13, -8.5),
  wall("join-e-a", 13, -20.5, 13, -16.2),
  wall("join-e-b", 13, -13.8, 13, -8.5),
];

export const WALK_RECTS: WalkRect[] = [
  { id: "west-wing", minX: -26.7, maxX: -12.55, minZ: -20.2, maxZ: 20.2 },
  { id: "east-wing", minX: 12.55, maxX: 26.7, minZ: -20.2, maxZ: 20.2 },
  { id: "north-bar", minX: -13.4, maxX: 13.4, minZ: -20.2, maxZ: -8.05 },
  { id: "courtyard", minX: -13.4, maxX: 13.4, minZ: -8.95, maxZ: 22.2 },
  { id: "south-apron", minX: -26.5, maxX: -12.55, minZ: 20.2, maxZ: 22.0 },
  { id: "door-s", minX: -20.9, maxX: -19.1, minZ: 20.1, maxZ: 21.2 },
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
  atlas: { id: "atlas", minX: -26.7, maxX: -13.2, minZ: -20.2, maxZ: -4 },
  borealis: { id: "borealis", minX: -26.7, maxX: -13.2, minZ: -4, maxZ: 11 },
  reception: { id: "reception", minX: -26.7, maxX: -13.2, minZ: 11, maxZ: 20.2 },
  studio: { id: "studio", minX: 13.2, maxX: 26.7, minZ: -20.2, maxZ: 1 },
  kitchen: { id: "kitchen", minX: 13.2, maxX: 26.7, minZ: 1, maxZ: 20.2 },
  direction: { id: "direction", minX: -12.8, maxX: -4.5, minZ: -20.2, maxZ: -8.7 },
  admin: { id: "admin", minX: -4.5, maxX: 4.5, minZ: -20.2, maxZ: -8.7 },
  meeting: { id: "meeting", minX: 4.5, maxX: 12.8, minZ: -20.2, maxZ: -8.7 },
  courtyard: { id: "courtyard", minX: -12.7, maxX: 12.7, minZ: -8.2, maxZ: 22.2 },
};

export const ZONE_LABELS: Record<string, string> = {
  atlas: "Open space Atlas",
  borealis: "Open space Boréalis",
  studio: "Studio de contenu",
  direction: "Direction",
  admin: "Administration",
  meeting: "Salle de réunion",
  kitchen: "Cuisine & café",
  reception: "Accueil",
  courtyard: "Cour",
};

export const ZONE_FOCUS: Record<string, { x: number; z: number }> = {
  atlas: { x: -20, z: -12 },
  borealis: { x: -20, z: 3.5 },
  reception: { x: -20, z: 15.5 },
  studio: { x: 20, z: -10 },
  kitchen: { x: 20, z: 10 },
  direction: { x: -8.6, z: -14.5 },
  admin: { x: 0, z: -14.5 },
  meeting: { x: 8.6, z: -14.5 },
  courtyard: { x: 0, z: 6 },
};
