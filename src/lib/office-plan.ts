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
  desk("direction-01", "direction", -8.8, -1.7, 0),
  desk("leo-hector", "leo", 3.15, -1.85, Math.PI),
  desk("vilaoui-01", "vilaoui", -10.6, -10.7, 0),
  desk("vilaoui-02", "vilaoui", -7.4, -10.7, 0),
  desk("vilaoui-03", "vilaoui", -10.6, -8.7, 0),
  desk("vilaoui-04", "vilaoui", -7.4, -8.7, 0),
  desk("bedrock-pb-01", "bedrock", 7.2, -10.3, Math.PI),
  desk("bedrock-ng-01", "bedrock", 10.7, -10.3, Math.PI),
  desk("palajava-01", "palajava", 8.8, -1.5, Math.PI),
  desk("recube-ops-01", "recube", -3.3, 7.5, Math.PI),
  desk("recube-ops-02", "recube", 3.3, 7.5, Math.PI),
];

export const SPEAK_SLOT: StandSlot = { id: "speak", x: 0, z: 0.5, yaw: Math.PI };

// +x is on the left of Léo's screen: the queue fills that side first, away from the monitor.
export const WAIT_SLOTS: StandSlot[] = [
  { id: "wait-1", x: 1.75, z: 1.85, yaw: Math.PI },
  { id: "wait-2", x: -1.75, z: 1.85, yaw: Math.PI },
  { id: "wait-3", x: 2.85, z: 1.85, yaw: Math.PI },
  { id: "wait-4", x: -2.85, z: 1.85, yaw: Math.PI },
  { id: "wait-5", x: 2.3, z: 2.45, yaw: Math.PI },
  { id: "wait-6", x: -2.3, z: 2.45, yaw: Math.PI },
];

export const LEO_DESK = { x: 0, z: -1.85, rotY: Math.PI, width: 2.5, depth: 1.15 };

export const DESK_BY_ID = new Map(DESKS.map((item) => [item.id, item]));

export const MEETING_SLOTS: StandSlot[] = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  return {
    id: `meet-${index}`,
    x: -8.8 + Math.cos(angle) * 1.5,
    z: 0.7 + Math.sin(angle) * 1.1,
    yaw: angle + Math.PI,
  };
});

export const BREAK_SPOTS: Record<string, StandSlot[]> = {
  coffee: [
    { id: "coffee-1", x: -7.4, z: 3.7, yaw: 0 },
    { id: "coffee-2", x: -6.2, z: 3.7, yaw: 0 },
    { id: "coffee-3", x: 6.2, z: 3.7, yaw: 0 },
    { id: "coffee-4", x: 7.4, z: 3.7, yaw: 0 },
  ],
  lunch: [
    { id: "lunch-1", x: -6.4, z: 9.2, yaw: 0 },
    { id: "lunch-2", x: 6.4, z: 9.2, yaw: 0 },
    { id: "lunch-3", x: -6.4, z: 8.2, yaw: Math.PI },
    { id: "lunch-4", x: 6.4, z: 8.2, yaw: Math.PI },
  ],
  relax: [
    { id: "relax-1", x: -3.6, z: 3.7, yaw: 0.4 },
    { id: "relax-2", x: 3.6, z: 3.7, yaw: -0.3 },
    { id: "relax-3", x: 0, z: -6.1, yaw: 0.2 },
  ],
  outdoor: [
    { id: "out-1", x: -10.6, z: 3.7, yaw: 0.2 },
    { id: "out-2", x: 10.6, z: 3.7, yaw: -0.4 },
    { id: "out-3", x: -10.6, z: -6.1, yaw: 1.2 },
    { id: "out-4", x: 10.6, z: -6.1, yaw: 3.0 },
  ],
  exit: [
    { id: "exit-1", x: -8.2, z: 9.6, yaw: 0 },
    { id: "exit-2", x: 8.2, z: 9.6, yaw: 0 },
  ],
};

export const MAILBOXES = {
  "mailbox-reception": {
    id: "mailbox-reception",
    x: -10.4,
    z: 3.85,
    standX: -10.4,
    standZ: 3.05,
    yaw: 0,
  },
  "mailbox-kitchen": {
    id: "mailbox-kitchen",
    x: 10.4,
    z: 3.85,
    standX: 10.4,
    standZ: 3.05,
    yaw: 0,
  },
} as const;

export const STATIC_PROPS: PropBox[] = [
  { id: "leo-desk", kind: "table", minX: -1.25, maxX: 1.25, minZ: -2.4, maxZ: -1.3, height: 0.78, color: "#6b4423" },
  { id: "leo-plant", kind: "plant", minX: 4.2, maxX: 5.0, minZ: -5.1, maxZ: -4.3, height: 1.1, color: "#3f7d4e" },
  { id: "leo-board", kind: "board", minX: -4.8, maxX: -2.6, minZ: -5.25, maxZ: -5.05, height: 1.6, color: "#1e293b" },
  { id: "leo-sofa", kind: "sofa", minX: -4.9, maxX: -3.1, minZ: -0.3, maxZ: 1.3, height: 0.8, color: "#7c5a3a" },
  { id: "leo-shelf", kind: "shelf", minX: -5.05, maxX: -4.25, minZ: -4.6, maxZ: -3.2, height: 1.8, color: "#5c4030" },
  { id: "wait-chair-1", kind: "chair", minX: 1.45, maxX: 2.05, minZ: 1.6, maxZ: 2.15, height: 0.5, color: "#334155" },
  { id: "wait-chair-2", kind: "chair", minX: -2.05, maxX: -1.45, minZ: 1.6, maxZ: 2.15, height: 0.5, color: "#334155" },
  { id: "wait-chair-3", kind: "chair", minX: 2.55, maxX: 3.15, minZ: 1.6, maxZ: 2.15, height: 0.5, color: "#334155" },
  { id: "wait-chair-4", kind: "chair", minX: -3.15, maxX: -2.55, minZ: 1.6, maxZ: 2.15, height: 0.5, color: "#334155" },
  { id: "mailbox-r", kind: "mailbox", minX: -10.75, maxX: -10.05, minZ: 3.55, maxZ: 4.15, height: 1.2, color: "#c45c26" },
  { id: "mailbox-k", kind: "mailbox", minX: 10.05, maxX: 10.75, minZ: 3.55, maxZ: 4.15, height: 1.2, color: "#c45c26" },
  { id: "vilaoui-plant", kind: "plant", minX: -12.2, maxX: -11.3, minZ: -12.0, maxZ: -11.1, height: 0.9, color: "#3f7d4e" },
  { id: "vilaoui-shelf", kind: "shelf", minX: -12.3, maxX: -11.5, minZ: -9.6, maxZ: -8.2, height: 1.7, color: "#312e81" },
  { id: "bedrock-plant", kind: "plant", minX: 11.3, maxX: 12.2, minZ: -12.0, maxZ: -11.1, height: 0.9, color: "#3f7d4e" },
  { id: "direction-shelf", kind: "shelf", minX: -12.3, maxX: -11.5, minZ: -4.6, maxZ: -3.2, height: 1.7, color: "#334155" },
  { id: "java-shelf", kind: "shelf", minX: 11.5, maxX: 12.3, minZ: -4.6, maxZ: -3.2, height: 1.7, color: "#9a3412" },
  { id: "recube-plant", kind: "plant", minX: 7.6, maxX: 8.6, minZ: 9.4, maxZ: 10.3, height: 0.9, color: "#3f7d4e" },
  { id: "recube-shelf", kind: "shelf", minX: -8.9, maxX: -8.1, minZ: 8.4, maxZ: 9.8, height: 1.7, color: "#5b21b6" },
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
  ...STATIC_PROPS.filter((prop) => prop.kind !== "chair").map((prop) => ({
    id: prop.id,
    minX: prop.minX,
    maxX: prop.maxX,
    minZ: prop.minZ,
    maxZ: prop.maxZ,
  })),
];

export const FIRST_PERSON_OBSTACLES: Aabb[] = [
  ...FURNITURE_OBSTACLES,
  ...DESKS.map(chairObstacle),
];
