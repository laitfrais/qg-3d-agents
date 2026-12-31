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

export const DESKS: DeskSlot[] = [
  // Chef de cabinet: head of the Recube room, facing the door.
  desk("direction-01", "direction", 0, -9.2, Math.PI, "recube"),
  // Léo's assistant, the only one with a desk in his office: facing Léo.
  desk("leo-hector", "leo", 1.85, -0.6, 0),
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
  // Support: the two north corners of the Recube room, in line with the room.
  desk("recube-support-01", "recube", -3.95, -10.65, Math.PI),
  desk("recube-support-02", "recube", 3.95, -10.65, Math.PI),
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
 * it trails that way, away from the monitor, then carries on along the other
 * side, clear of Hector's desk.
 */
export const WAIT_SLOTS: StandSlot[] = [
  [0.75, 1.15], [1.55, 1.6], [2.45, 1.55], [3.35, 1.4], [4.2, 1.1], [4.2, 0.2],
  [-0.85, 1.3], [-1.7, 1.0], [-2.5, 1.4], [-2.6, 0.5], [-1.7, 0.1],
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
