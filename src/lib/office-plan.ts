import type { ZoneId } from "./types";

export type DeskSlot = {
  id: string;
  zoneId: ZoneId;
  /** Room the desk physically stands in (a ZONE_BOUNDS key). The zone stays the data one. */
  room: string;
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
  room: string = zoneId,
): DeskSlot {
  const seatDist = 0.68;
  return {
    id,
    zoneId,
    room,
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
  // Chef de cabinet: in Léo's office, facing Hector's twin spot.
  desk("direction-01", "direction", -3.15, -1.85, Math.PI, "leo"),
  desk("leo-hector", "leo", 3.15, -1.85, Math.PI),
  desk("vilaoui-01", "vilaoui", 6.75, -3.7, 0),
  desk("vilaoui-02", "vilaoui", 9.25, -3.7, 0),
  desk("vilaoui-03", "vilaoui", 6.75, -1.5, 0),
  desk("vilaoui-04", "vilaoui", 9.25, -1.5, 0),
  // Chefs de projet : devant leur équipe, face à elle (voir team-slots.ts).
  desk("bedrock-pb-01", "bedrock", 7.2, -8.75, 0),
  desk("bedrock-ng-01", "bedrock", 10.8, -8.75, 0),
  desk("palajava-01", "palajava", -9, -8.75, 0),
  desk("recube-ops-01", "recube", -1.8, -10.2, Math.PI),
  desk("recube-ops-02", "recube", 1.8, -10.2, Math.PI),
  // Vie de Léo: two desks along the west wall, two along the east wall around the door.
  desk("perso-01", "perso", -10.24, -2.2, Math.PI / 2),
  desk("perso-02", "perso", -10.24, -0.4, Math.PI / 2),
  desk("perso-03", "perso", -5.76, -2.0, -Math.PI / 2),
  desk("perso-04", "perso", -5.76, 1.75, -Math.PI / 2),
];

const LEO_Z = -2.68;

export const SPEAK_SLOT: StandSlot = { id: "speak", x: 0, z: 0.5, yaw: Math.PI };

/*
 * The queue: one line behind the speaker. +x is on the left of Léo's screen, so
 * it trails that way, away from the monitor, then carries on along the other side.
 */
export const WAIT_SLOTS: StandSlot[] = [
  [0.75, 1.15], [1.55, 1.6], [2.45, 1.55], [3.35, 1.4], [4.2, 1.1], [4.2, 0.2],
  [3.3, 0.2], [2.4, 0.3], [1.55, 0.35], [-0.85, 1.3], [-1.7, 1.0],
].map(([x, z], index) => ({
  id: `wait-${index + 1}`,
  x,
  z,
  // Everyone looks toward Léo.
  yaw: Math.atan2(-x, LEO_Z - z),
}));

export const LEO_DESK = { x: 0, z: -1.85, rotY: Math.PI, width: 2.5, depth: 1.15 };

export const DESK_BY_ID = new Map(DESKS.map((item) => [item.id, item]));

/** Around the table of the meeting room. */
export const MEETING_SLOTS: StandSlot[] = Array.from({ length: 16 }, (_, index) => {
  const angle = ((index + 0.5) / 16) * Math.PI * 2;
  const x = Math.cos(angle) * 3.1;
  const z = Math.sin(angle) * 1.95;
  return { id: `meet-${index}`, x, z: 7.8 + z, yaw: Math.atan2(-x, -z) };
});

export const BREAK_SPOTS: Record<string, StandSlot[]> = {
  coffee: [
    { id: "coffee-1", x: -11.45, z: 8.9, yaw: -Math.PI / 2 },
    { id: "coffee-2", x: -11.45, z: 9.8, yaw: -Math.PI / 2 },
    { id: "coffee-3", x: -10.6, z: 9.2, yaw: -Math.PI / 2 },
    { id: "coffee-4", x: -8.9, z: 9.6, yaw: 0 },
  ],
  lunch: [
    { id: "lunch-1", x: -9.35, z: 7.2, yaw: -Math.PI / 2 },
    { id: "lunch-2", x: -9.35, z: 8.0, yaw: -Math.PI / 2 },
    { id: "lunch-3", x: -6.3, z: 6.4, yaw: -Math.PI / 2 },
    { id: "lunch-4", x: -6.3, z: 8.8, yaw: -Math.PI / 2 },
  ],
  relax: [
    { id: "relax-1", x: 6.6, z: 7.5, yaw: 0.95 },
    { id: "relax-2", x: 11.4, z: 7.5, yaw: -0.95 },
    { id: "relax-3", x: 9, z: 7.6, yaw: 0 },
  ],
  outdoor: [
    { id: "out-1", x: -11.8, z: 4.3, yaw: -Math.PI / 2 },
    { id: "out-2", x: 11.8, z: 4.3, yaw: Math.PI / 2 },
    { id: "out-3", x: -12.0, z: -6.1, yaw: -Math.PI / 2 },
    { id: "out-4", x: 12.0, z: -6.1, yaw: Math.PI / 2 },
  ],
  // The two ends of the central corridor: where people come in and leave.
  exit: [
    { id: "exit-1", x: -12.2, z: 2.6, yaw: -Math.PI / 2 },
    { id: "exit-2", x: 12.2, z: 2.6, yaw: Math.PI / 2 },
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
