import type { ZoneId } from "./types";
import type { Aabb } from "./building-plan";

export type DeskSlot = {
  id: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  rotY: number;
  seatX: number;
  seatZ: number;
};

export type PropBox = Aabb & {
  kind: string;
  height: number;
  color: string;
};

export type StandSlot = {
  id: string;
  x: number;
  z: number;
  yaw: number;
};

function desk(
  id: string,
  zoneId: ZoneId,
  x: number,
  z: number,
  rotY: number,
): DeskSlot {
  const seatDist = 0.72;
  return {
    id,
    zoneId,
    x,
    z,
    rotY,
    seatX: x + Math.sin(rotY) * seatDist,
    seatZ: z + Math.cos(rotY) * seatDist,
  };
}

function gridDesks(
  prefix: string,
  zoneId: ZoneId,
  originX: number,
  originZ: number,
  cols: number,
  rows: number,
  stepX: number,
  stepZ: number,
  rotY: number,
): DeskSlot[] {
  const desks: DeskSlot[] = [];
  let n = 1;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      desks.push(
        desk(
          `${prefix}-${String(n).padStart(2, "0")}`,
          zoneId,
          originX + col * stepX,
          originZ + row * stepZ,
          rotY,
        ),
      );
      n += 1;
    }
  }
  return desks;
}

export const DESKS: DeskSlot[] = [
  ...gridDesks("vilaoui", "vilaoui", -24.4, -16.8, 3, 2, 2.6, 3.2, 0),
  ...gridDesks("recube-ng", "recube", 15.4, -18.0, 2, 1, 2.6, 3.2, Math.PI),
  ...gridDesks("recube-pb", "recube", 15.4, -12.2, 2, 1, 2.6, 3.2, Math.PI),
  ...gridDesks("recube-pj", "recube", 15.4, -6.2, 2, 1, 2.6, 3.2, Math.PI),
  desk("recube-ops-01", "recube", 23.2, -15.6, Math.PI),
  desk("recube-ops-02", "recube", 23.2, -8.2, Math.PI),
  ...gridDesks("direction", "direction", -10.8, -17.4, 3, 1, 3.0, 3.2, 0),
  ...gridDesks("reception", "reception", -24.2, 13.4, 2, 2, 2.6, 3.0, 0),
  ...gridDesks("kitchen", "kitchen", 15.8, 4.2, 2, 2, 2.8, 3.2, Math.PI),
];

export const DESK_BY_ID = new Map(DESKS.map((item) => [item.id, item]));

export const MEETING_SLOTS: StandSlot[] = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  return {
    id: `meet-${index}`,
    x: 8.6 + Math.cos(angle) * 2.3,
    z: -14.6 + Math.sin(angle) * 1.7,
    yaw: angle + Math.PI,
  };
});

export const BREAK_SPOTS: Record<string, StandSlot[]> = {
  coffee: [
    { id: "coffee-1", x: 16.4, z: 16.6, yaw: Math.PI },
    { id: "coffee-2", x: 18.2, z: 16.6, yaw: Math.PI },
    { id: "coffee-3", x: 20.0, z: 16.6, yaw: Math.PI },
    { id: "coffee-4", x: 21.8, z: 16.6, yaw: Math.PI },
  ],
  lunch: [
    { id: "lunch-1", x: 17.2, z: 12.4, yaw: 0 },
    { id: "lunch-2", x: 19.4, z: 12.4, yaw: 0 },
    { id: "lunch-3", x: 21.6, z: 12.4, yaw: 0 },
    { id: "lunch-4", x: 17.2, z: 14.2, yaw: Math.PI },
    { id: "lunch-5", x: 19.4, z: 14.2, yaw: Math.PI },
    { id: "lunch-6", x: 21.6, z: 14.2, yaw: Math.PI },
  ],
  relax: [
    { id: "relax-1", x: -8.4, z: -4.6, yaw: 0.4 },
    { id: "relax-2", x: -6.2, z: -4.2, yaw: -0.3 },
    { id: "relax-3", x: 7.8, z: -4.4, yaw: 0.2 },
  ],
  outdoor: [
    { id: "out-1", x: -4.5, z: 6.2, yaw: 0.2 },
    { id: "out-2", x: 4.8, z: 6.4, yaw: -0.4 },
    { id: "out-3", x: 0.2, z: 3.2, yaw: 1.2 },
    { id: "out-4", x: -3.2, z: 18.4, yaw: 3.0 },
    { id: "out-5", x: 3.4, z: 18.6, yaw: 3.2 },
  ],
  exit: [
    { id: "exit-1", x: -20.0, z: 21.2, yaw: 0 },
    { id: "exit-2", x: -18.6, z: 21.4, yaw: 0 },
  ],
};

export const MAILBOXES = {
  "mailbox-reception": {
    id: "mailbox-reception",
    x: -15.2,
    z: 18.6,
    standX: -15.2,
    standZ: 17.5,
    yaw: 0,
  },
  "mailbox-kitchen": {
    id: "mailbox-kitchen",
    x: 24.6,
    z: 18.4,
    standX: 24.6,
    standZ: 17.3,
    yaw: 0,
  },
} as const;

export const STATIC_PROPS: PropBox[] = [
  { id: "meet-table", kind: "table", minX: 7.0, maxX: 10.2, minZ: -15.5, maxZ: -13.7, height: 0.75, color: "#6b4a32" },
  { id: "recep-desk", kind: "counter", minX: -22.4, maxX: -17.6, minZ: 17.6, maxZ: 18.6, height: 1.05, color: "#d9c7a3" },
  { id: "kitchen-counter", kind: "counter", minX: 14.2, maxX: 25.6, minZ: 18.8, maxZ: 19.8, height: 0.95, color: "#cfd6de" },
  { id: "kitchen-island", kind: "table", minX: 17.0, maxX: 22.0, minZ: 12.0, maxZ: 14.6, height: 0.9, color: "#e8edf2" },
  { id: "pool", kind: "pool", minX: -3.4, maxX: 3.4, minZ: 14.6, maxZ: 19.4, height: 0.15, color: "#3aa0d8" },
  { id: "planter-1", kind: "plant", minX: -12.2, maxX: -11.2, minZ: -7.4, maxZ: -6.4, height: 0.8, color: "#3f7d4e" },
  { id: "planter-2", kind: "plant", minX: 11.2, maxX: 12.2, minZ: -7.4, maxZ: -6.4, height: 0.8, color: "#3f7d4e" },
  { id: "mailbox-r", kind: "mailbox", minX: -15.55, maxX: -14.85, minZ: 18.3, maxZ: 18.9, height: 1.2, color: "#c45c26" },
  { id: "mailbox-k", kind: "mailbox", minX: 24.25, maxX: 24.95, minZ: 18.1, maxZ: 18.7, height: 1.2, color: "#c45c26" },
  { id: "sofa-1", kind: "sofa", minX: -9.4, maxX: -7.2, minZ: -5.4, maxZ: -4.4, height: 0.7, color: "#3d4f6f" },
  { id: "sofa-2", kind: "sofa", minX: 7.0, maxX: 9.2, minZ: -5.3, maxZ: -4.3, height: 0.7, color: "#3d4f6f" },
];

export function deskObstacle(slot: DeskSlot): Aabb {
  return {
    id: `desk-${slot.id}`,
    minX: slot.x - 0.7,
    maxX: slot.x + 0.7,
    minZ: slot.z - 0.4,
    maxZ: slot.z + 0.4,
  };
}

export function chairObstacle(slot: DeskSlot): Aabb {
  return {
    id: `chair-${slot.id}`,
    minX: slot.seatX - 0.28,
    maxX: slot.seatX + 0.28,
    minZ: slot.seatZ - 0.28,
    maxZ: slot.seatZ + 0.28,
  };
}

export const FURNITURE_OBSTACLES: Aabb[] = [
  ...DESKS.map(deskObstacle),
  ...STATIC_PROPS.filter((prop) => prop.kind !== "pool").map((prop) => ({
    id: prop.id,
    minX: prop.minX,
    maxX: prop.maxX,
    minZ: prop.minZ,
    maxZ: prop.maxZ,
  })),
  {
    id: "pool",
    minX: -3.4,
    maxX: 3.4,
    minZ: 14.6,
    maxZ: 19.4,
  },
];

export const FIRST_PERSON_OBSTACLES: Aabb[] = [
  ...FURNITURE_OBSTACLES,
  ...DESKS.map(chairObstacle),
];
