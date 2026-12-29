import type { ZoneId } from "./types";

export type DeskSlot = {
  id: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  rotY: number;
  seatX: number;
  seatZ: number;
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
  const seatDist = 0.68;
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
  desk("direction-01", "direction", -8, -1.7, Math.PI),
  desk("leo-hector", "leo", 3.15, -1.85, Math.PI),
  desk("vilaoui-01", "vilaoui", -10.6, -10.7, 0),
  desk("vilaoui-02", "vilaoui", -7.4, -10.7, 0),
  desk("vilaoui-03", "vilaoui", -10.6, -8.7, 0),
  desk("vilaoui-04", "vilaoui", -7.4, -8.7, 0),
  desk("bedrock-pb-01", "bedrock", 7.2, -10.3, Math.PI),
  desk("bedrock-ng-01", "bedrock", 10.7, -10.3, Math.PI),
  desk("palajava-01", "palajava", 8, -1.5, Math.PI),
  desk("recube-ops-01", "recube", -3.3, 7.5, Math.PI),
  desk("recube-ops-02", "recube", 3.3, 7.5, Math.PI),
  desk("perso-01", "perso", 12.24, 6.3, -Math.PI / 2),
];

export const SPEAK_SLOT: StandSlot = { id: "speak", x: 0, z: 0.5, yaw: Math.PI };

// +x is on the left of Léo's screen: the queue fills that side first, away from the monitor.
export const WAIT_SLOTS: StandSlot[] = [
  { id: "wait-1", x: 1.75, z: 1.85, yaw: Math.PI },
  { id: "wait-2", x: -1.75, z: 1.85, yaw: Math.PI },
  { id: "wait-3", x: 2.8, z: 1.25, yaw: Math.PI },
  { id: "wait-4", x: -2.6, z: 0.55, yaw: Math.PI },
  { id: "wait-5", x: 2.6, z: 0.4, yaw: Math.PI },
  { id: "wait-6", x: -1.7, z: 0.8, yaw: Math.PI },
];

export const LEO_DESK = { x: 0, z: -1.85, rotY: Math.PI, width: 2.5, depth: 1.15 };

export const DESK_BY_ID = new Map(DESKS.map((item) => [item.id, item]));

export const MEETING_SLOTS: StandSlot[] = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  return {
    id: `meet-${index}`,
    x: -8 + Math.cos(angle) * 1.5,
    z: 0.7 + Math.sin(angle) * 1.1,
    yaw: angle + Math.PI,
  };
});

export const BREAK_SPOTS: Record<string, StandSlot[]> = {
  coffee: [
    { id: "coffee-1", x: -11.45, z: 8.9, yaw: -Math.PI / 2 },
    { id: "coffee-2", x: -11.45, z: 9.8, yaw: -Math.PI / 2 },
    { id: "coffee-3", x: -10.6, z: 9.2, yaw: -Math.PI / 2 },
    { id: "coffee-4", x: -9.85, z: 9.25, yaw: 0 },
  ],
  lunch: [
    { id: "lunch-1", x: -9.85, z: 6.9, yaw: -Math.PI / 2 },
    { id: "lunch-2", x: -9.85, z: 8.2, yaw: -Math.PI / 2 },
    { id: "lunch-3", x: -11.75, z: 7.5, yaw: Math.PI / 2 },
    { id: "lunch-4", x: -11.75, z: 6.4, yaw: Math.PI / 2 },
  ],
  relax: [
    { id: "relax-1", x: -3.6, z: 3.7, yaw: 0.4 },
    { id: "relax-2", x: 3.6, z: 3.7, yaw: -0.3 },
    { id: "relax-3", x: 0, z: -8.5, yaw: Math.PI },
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
    x: -12.47,
    z: 3.8,
    standX: -11.75,
    standZ: 3.8,
    yaw: -Math.PI / 2,
  },
  "mailbox-kitchen": {
    id: "mailbox-kitchen",
    x: 12.47,
    z: 3.8,
    standX: 11.75,
    standZ: 3.8,
    yaw: Math.PI / 2,
  },
} as const;
