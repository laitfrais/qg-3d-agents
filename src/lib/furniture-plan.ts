/*
 * Single source of truth for every piece of furniture: what is drawn, what
 * blocks agents and the walk mode, and what scripts/test-layout.ts checks.
 * Chairs, screens and keyboards are derived from the desk slots.
 *
 * `x`/`z` is always the middle of the footprint (the GLB origins are corners).
 * Models face +Z at rotY 0: a chair or sofa has its backrest on -Z.
 */

import type { Aabb } from "./building-plan";
import { DESKS, LEO_DESK, type DeskSlot } from "./office-plan";

/** Native bounding box [x, y, z] of each GLB, checked against the files by the layout test. */
export const MODEL_SIZE = {
  desk: [0.734, 0.384, 0.392],
  chairdesk: [0.335, 0.608, 0.314],
  computerscreen: [0.393, 0.294, 0.104],
  computerkeyboard: [0.282, 0.028, 0.118],
  "kaykit-chair": [0.75, 1.258, 0.845],
  loungesofa: [0.98, 0.46, 0.41],
  loungechair: [0.49, 0.46, 0.41],
  tablecoffee: [0.661, 0.23, 0.4],
  bookcaseclosed: [0.4, 0.85, 0.25],
  bookcaseopen: [0.4, 0.88, 0.25],
  pottedplant: [0.212, 0.654, 0.241],
  plantsmall1: [0.095, 0.14, 0.095],
  plantsmall2: [0.095, 0.14, 0.095],
  lamproundfloor: [0.152, 0.86, 0.176],
  lampsquarefloor: [0.12, 0.86, 0.12],
  rugrectangle: [1.57, 0.01, 0.92],
  ruground: [0.92, 0.01, 0.92],
} as const;

export type ModelName = keyof typeof MODEL_SIZE;

/** Procedural pieces, drawn by the scene from their footprint. */
export type CustomName = "leo-desk" | "grok-terminal" | "mailbox" | "kitchen" | "vending" | "table";

export type FurnitureKind = "desk" | "chair" | "screen" | "keyboard" | "seat" | "coffee-table" | "storage" | "decor" | "rug";

export type Furnishing = {
  id: string;
  room: string;
  kind: FurnitureKind;
  x: number;
  z: number;
  y: number;
  rotY: number;
  /** Footprint in world axes, after rotation. */
  width: number;
  depth: number;
  height: number;
  model?: ModelName;
  custom?: CustomName;
  tint?: string;
};

export const DESK_HEIGHT = 0.76;

type Placed = { x: number; z: number; rotY?: number; y?: number; tint?: string };

/** A model scaled either to a height or to its native width (local X). */
function item(
  id: string,
  room: string,
  kind: FurnitureKind,
  model: ModelName,
  size: { height: number } | { width: number },
  { x, z, rotY = 0, y = 0, tint }: Placed,
): Furnishing {
  const [sx, sy, sz] = MODEL_SIZE[model];
  const scale = "width" in size ? size.width / sx : size.height / sy;
  const turned = Math.abs(Math.sin(rotY)) > 0.5;
  return {
    id, room, kind, model, x, z, y, rotY, tint,
    width: (turned ? sz : sx) * scale,
    depth: (turned ? sx : sz) * scale,
    height: sy * scale,
  };
}

function custom(
  id: string,
  room: string,
  kind: FurnitureKind,
  name: CustomName,
  [width, height, depth]: [number, number, number],
  { x, z, rotY = 0, y = 0, tint }: Placed,
): Furnishing {
  return { id, room, kind, custom: name, x, z, y, rotY, tint, width, depth, height };
}

function deskTint(slot: DeskSlot): { desk?: string; chair?: string } {
  if (slot.zoneId === "perso") return { desk: "#a8744a", chair: "#e07a5f" };
  if (slot.zoneId === "vilaoui") return { desk: "#312e81", chair: "#818cf8" };
  if (slot.zoneId === "recube") return { desk: "#5b21b6", chair: "#7c3aed" };
  if (slot.zoneId === "palajava" || slot.id.startsWith("bedrock-pb")) return { desk: "#9a3412", chair: "#ff5c00" };
  if (slot.id.startsWith("bedrock-ng")) return { desk: "#3730a3", chair: "#6864ff" };
  return {};
}

/** Desk, chair, screen and keyboard of one work station, all from the slot. */
export function deskSet(slot: DeskSlot): Furnishing[] {
  const tint = deskTint(slot);
  // Unit vector from the desk toward its chair.
  const fx = Math.sin(slot.rotY);
  const fz = Math.cos(slot.rotY);
  const at = (offset: number) => ({ x: slot.x + fx * offset, z: slot.z + fz * offset });
  return [
    item(`desk-${slot.id}`, slot.room, "desk", "desk", { height: DESK_HEIGHT }, { x: slot.x, z: slot.z, rotY: slot.rotY, tint: tint.desk }),
    // Turned half a turn: the sitter looks back at the desk.
    item(`chair-${slot.id}`, slot.room, "chair", "chairdesk", { height: 0.98 }, { x: slot.seatX, z: slot.seatZ, rotY: slot.rotY + Math.PI, tint: tint.chair }),
    item(`screen-${slot.id}`, slot.room, "screen", "computerscreen", { height: 0.42 }, { ...at(-0.2), y: DESK_HEIGHT, rotY: slot.rotY }),
    item(`keys-${slot.id}`, slot.room, "keyboard", "computerkeyboard", { height: 0.04 }, { ...at(0.16), y: DESK_HEIGHT, rotY: slot.rotY }),
  ];
}

/** Where someone stands to talk to the person at a desk: beside the chair. */
export function besideSeat(slot: DeskSlot): { x: number; z: number } {
  return { x: slot.seatX + Math.cos(slot.rotY) * 0.8, z: slot.seatZ - Math.sin(slot.rotY) * 0.8 };
}

const E = Math.PI / 2; // faces +X
const W = -Math.PI / 2; // faces -X
const N = Math.PI; // faces -Z
// rotY 0 faces +Z (south).

const seat = (id: string, room: string, model: "loungesofa" | "loungechair", width: number, at: Placed) =>
  item(id, room, "seat", model, { width }, at);
const coffeeTable = (id: string, room: string, at: Placed) => item(id, room, "coffee-table", "tablecoffee", { width: 0.85 }, at);
const shelf = (id: string, room: string, model: "bookcaseclosed" | "bookcaseopen", at: Placed) =>
  item(id, room, "storage", model, { height: 1.7 }, at);
const plant = (id: string, room: string, model: "pottedplant" | "plantsmall1" | "plantsmall2", height: number, at: Placed) =>
  item(id, room, "decor", model, { height }, at);
const rug = (id: string, room: string, width: number, at: Placed) =>
  item(id, room, "rug", "rugrectangle", { width }, { y: 0.02, ...at });
const chair = (id: string, room: string, at: Placed) => item(id, room, "chair", "kaykit-chair", { height: 0.9 }, at);

export const DECOR: Furnishing[] = [
  // Bureau de Léo: his desk, a lounge in the south-west corner, visitor chairs along the south glass.
  custom("leo-desk", "leo", "desk", "leo-desk", [LEO_DESK.width, 0.78, LEO_DESK.depth], { x: LEO_DESK.x, z: LEO_DESK.z }),
  item("leo-chair", "leo", "chair", "chairdesk", { height: 1.12 }, { x: 0, z: -2.74, tint: "#3f2a1d" }),
  custom("grok", "leo", "decor", "grok-terminal", [0.55, 1.1, 0.28], { x: 1.6, z: -3.15 }),
  seat("leo-sofa", "leo", "loungesofa", 1.7, { x: -3.65, z: 2.28, rotY: N, tint: "#6d4c35" }),
  coffeeTable("leo-table", "leo", { x: -3.65, z: 1.35 }),
  seat("leo-armchair", "leo", "loungechair", 0.8, { x: -4.6, z: 1.35, rotY: E, tint: "#6d4c35" }),
  ...[2.55, 3.2, 3.85, 4.5].map((x, i) => chair(`wait-chair-${i + 1}`, "leo", { x, z: 2.33, rotY: N, tint: "#5c4636" })),
  shelf("leo-shelf-w", "leo", "bookcaseclosed", { x: -4.8, z: -3.9, rotY: E }),
  shelf("leo-shelf-e", "leo", "bookcaseopen", { x: 4.8, z: -3.9, rotY: W }),
  plant("leo-plant", "leo", "pottedplant", 1.25, { x: 4.6, z: -4.8 }),
  plant("leo-plant-2", "leo", "plantsmall2", 0.7, { x: 4.75, z: -2.6 }),
  item("leo-lamp", "leo", "decor", "lampsquarefloor", { height: 1.55 }, { x: -3.6, z: -5.0 }),
  rug("leo-rug", "leo", 3.4, { x: 0, z: -1.7, y: 0.022, tint: "#8a6236" }),
  item("speak-rug", "leo", "rug", "ruground", { width: 1.7 }, { x: 0, z: 0.5, y: 0.025, tint: "#d6b25e" }),

  // Salle PalaJava: one desk facing the door, a sofa on the west wall, a huddle table.
  seat("java-sofa", "palajava", "loungesofa", 1.6, { x: -12.3, z: -9.4, rotY: E, tint: "#9a3412" }),
  coffeeTable("java-table", "palajava", { x: -11.25, z: -9.4, rotY: E }),
  shelf("java-shelf", "palajava", "bookcaseopen", { x: -5.6, z: -10.9, rotY: W, tint: "#9a3412" }),
  shelf("java-shelf-2", "palajava", "bookcaseclosed", { x: -5.6, z: -9.9, rotY: W, tint: "#9a3412" }),
  plant("java-plant", "palajava", "plantsmall1", 0.7, { x: -12.35, z: -7.3, tint: "#ff5c00" }),
  plant("java-plant-2", "palajava", "pottedplant", 1.1, { x: -12.3, z: -12.1 }),
  custom("java-huddle", "palajava", "decor", "table", [0.9, 0.74, 0.9], { x: -6.7, z: -8.7 }),
  chair("java-huddle-chair-w", "palajava", { x: -7.52, z: -8.7, rotY: E, tint: "#9a3412" }),
  chair("java-huddle-chair-n", "palajava", { x: -6.7, z: -9.52, tint: "#9a3412" }),
  rug("java-rug", "palajava", 2.2, { x: -9, z: -10.3, tint: "#ff5c00" }),

  // Salle Vilaoui: two rows of two desks, a meeting corner behind them.
  shelf("vilaoui-shelf", "vilaoui", "bookcaseopen", { x: 10.39, z: 2.1, rotY: W, tint: "#312e81" }),
  shelf("vilaoui-shelf-w", "vilaoui", "bookcaseclosed", { x: 5.6, z: -3.7, rotY: E, tint: "#312e81" }),
  plant("vilaoui-plant", "vilaoui", "plantsmall1", 0.7, { x: 10.35, z: -4.9 }),
  plant("vilaoui-plant-2", "vilaoui", "pottedplant", 1.1, { x: 5.6, z: 2.3 }),
  custom("vilaoui-huddle", "vilaoui", "decor", "table", [0.9, 0.74, 0.9], { x: 9.4, z: 1.2 }),
  chair("vilaoui-huddle-chair-w", "vilaoui", { x: 8.58, z: 1.2, rotY: E, tint: "#818cf8" }),
  chair("vilaoui-huddle-chair-n", "vilaoui", { x: 9.4, z: 0.38, tint: "#818cf8" }),
  rug("vilaoui-rug", "vilaoui", 3.4, { x: 8, z: -2.3, tint: "#818cf8" }),

  // Salle Bedrock
  shelf("bedrock-shelf", "bedrock", "bookcaseclosed", { x: 12.39, z: -8.6, rotY: W }),
  plant("bedrock-plant", "bedrock", "plantsmall1", 0.7, { x: 12.35, z: -12.1, tint: "#ff5c00" }),
  plant("bedrock-plant-2", "bedrock", "pottedplant", 0.9, { x: 5.7, z: -12.0 }),
  rug("bedrock-rug-pb", "bedrock", 1.6, { x: 7.2, z: -10.5, tint: "#ff5c00" }),
  rug("bedrock-rug-ng", "bedrock", 1.6, { x: 10.7, z: -10.5, tint: "#6864ff" }),

  // Salle Détente: a lounge around one table, the sofa against the south wall.
  seat("det-sofa", "detente", "loungesofa", 1.9, { x: 9, z: 10.24, rotY: N, tint: "#4b7f74" }),
  coffeeTable("det-table", "detente", { x: 9, z: 9.1 }),
  seat("det-chair-w", "detente", "loungechair", 0.9, { x: 7.65, z: 9.1, rotY: E, tint: "#4b7f74" }),
  seat("det-chair-e", "detente", "loungechair", 0.9, { x: 10.35, z: 9.1, rotY: W, tint: "#4b7f74" }),
  shelf("det-shelf-w", "detente", "bookcaseopen", { x: 5.6, z: 8, rotY: E }),
  shelf("det-shelf-e", "detente", "bookcaseclosed", { x: 12.39, z: 8, rotY: W }),
  plant("det-plant-w", "detente", "pottedplant", 1.2, { x: 5.7, z: 10.3 }),
  plant("det-plant-e", "detente", "pottedplant", 1.2, { x: 12.3, z: 10.3 }),
  item("det-lamp", "detente", "decor", "lamproundfloor", { height: 1.45 }, { x: 12.3, z: 5.3 }),
  rug("det-rug", "detente", 3.0, { x: 9, z: 9.1, tint: "#6aa397" }),

  // Salle Recube: two desks, a sofa on the west wall.
  seat("recube-sofa", "recube", "loungesofa", 1.7, { x: -4.66, z: -9.2, rotY: E, tint: "#5b21b6" }),
  coffeeTable("recube-table", "recube", { x: -3.6, z: -9.2, rotY: E }),
  shelf("recube-shelf", "recube", "bookcaseclosed", { x: 4.77, z: -9.2, rotY: W, tint: "#5b21b6" }),
  plant("recube-plant-w", "recube", "plantsmall2", 0.65, { x: -4.7, z: -12.1, tint: "#7c3aed" }),
  plant("recube-plant-e", "recube", "pottedplant", 1.05, { x: 4.7, z: -12.1, tint: "#7c3aed" }),
  item("recube-lamp", "recube", "decor", "lamproundfloor", { height: 1.45 }, { x: -4.7, z: -7.35 }),
  rug("recube-rug", "recube", 3.6, { x: 0, z: -10.3, tint: "#7c3aed" }),

  // Salle de réunion: one long table, three chairs a side.
  custom("meeting-table", "meeting", "decor", "table", [3.8, 0.74, 1.3], { x: 0, z: 7.8 }),
  ...[-1.2, 0, 1.2].flatMap((x, i) => [
    chair(`meeting-chair-n${i}`, "meeting", { x, z: 6.8, tint: "#64748b" }),
    chair(`meeting-chair-s${i}`, "meeting", { x, z: 8.8, rotY: N, tint: "#64748b" }),
  ]),
  plant("meeting-plant-w", "meeting", "pottedplant", 1.2, { x: -4.7, z: 10.3 }),
  plant("meeting-plant-e", "meeting", "pottedplant", 1.2, { x: 4.7, z: 10.3 }),
  shelf("meeting-shelf", "meeting", "bookcaseopen", { x: 4.8, z: 8, rotY: W }),
  rug("meeting-rug", "meeting", 4.8, { x: 0, z: 7.8, tint: "#94a3b8" }),

  // Cafétéria: counter on the west wall, vending machine on the south wall, two tables.
  custom("pause-counter", "pause", "storage", "kitchen", [0.7, 0.92, 2], { x: -12.3, z: 9.4, rotY: E }),
  custom("pause-vending", "pause", "storage", "vending", [0.9, 1.9, 0.65], { x: -7.6, z: 10.32, rotY: N }),
  ...([["a", -10.5, 7.6], ["b", -7.3, 7.6]] as const).flatMap(([id, x, z]) => [
    custom(`pause-table-${id}`, "pause", "decor", "table", [0.9, 0.74, 0.9], { x, z }),
    chair(`pause-chair-${id}n`, "pause", { x, z: z - 0.82, tint: "#c98b5a" }),
    chair(`pause-chair-${id}s`, "pause", { x, z: z + 0.82, rotY: N, tint: "#c98b5a" }),
  ]),
  plant("pause-plant", "pause", "pottedplant", 1.1, { x: -12.35, z: 5.25 }),
  plant("pause-plant-2", "pause", "pottedplant", 1.1, { x: -5.6, z: 10.3 }),

  // Vie de Léo: Margot's desk on the west wall, a living room around it.
  seat("perso-sofa", "perso", "loungesofa", 1.9, { x: -8, z: -4.83, tint: "#c8553d" }),
  coffeeTable("perso-table", "perso", { x: -8, z: -3.9 }),
  seat("perso-armchair", "perso", "loungechair", 0.85, { x: -6.6, z: -3.9, rotY: W, tint: "#c8553d" }),
  shelf("perso-shelf", "perso", "bookcaseclosed", { x: -10.39, z: -3.7, rotY: E }),
  custom("perso-kitchen", "perso", "storage", "kitchen", [0.7, 0.92, 1.8], { x: -10.3, z: 1.4, rotY: E }),
  custom("perso-dining", "perso", "decor", "table", [0.9, 0.74, 0.9], { x: -6.4, z: 1.9 }),
  chair("perso-dining-chair", "perso", { x: -6.4, z: 1.08, tint: "#e07a5f" }),
  plant("perso-plant", "perso", "pottedplant", 1.2, { x: -5.6, z: -4.95 }),
  plant("perso-plant-2", "perso", "plantsmall2", 0.6, { x: -5.6, z: 2.4 }),
  item("perso-lamp", "perso", "decor", "lamproundfloor", { height: 1.45 }, { x: -10.35, z: -4.9 }),
  rug("perso-rug", "perso", 2.8, { x: -8, z: -3.9, tint: "#d9734e" }),
  rug("perso-rug-2", "perso", 2.0, { x: -8.4, z: 0.4, tint: "#e8b98a" }),

  // Central corridor: letter cabinets on the two end walls, plants against Léo's office.
  custom("mailbox-reception", "corridor", "storage", "mailbox", [0.35, 1.3, 0.9], { x: -12.47, z: 3.8, rotY: E }),
  custom("mailbox-kitchen", "corridor", "storage", "mailbox", [0.35, 1.3, 0.9], { x: 12.47, z: 3.8, rotY: W }),
  plant("corridor-plant-w", "corridor", "plantsmall1", 0.65, { x: -3.6, z: 3.2 }),
  plant("corridor-plant-e", "corridor", "plantsmall2", 0.65, { x: 3.6, z: 3.2 }),
];

export const FURNITURE: Furnishing[] = [...DESKS.flatMap(deskSet), ...DECOR];

export function footprint(piece: Furnishing): Aabb {
  return {
    id: piece.id,
    minX: piece.x - piece.width / 2,
    maxX: piece.x + piece.width / 2,
    minZ: piece.z - piece.depth / 2,
    maxZ: piece.z + piece.depth / 2,
  };
}

/** True for what stands on the floor and takes room there. */
export function onFloor(piece: Furnishing): boolean {
  return piece.kind !== "rug" && piece.y === 0;
}

/** Navigation: chairs are left out so agents can reach their own seat. */
export const FURNITURE_OBSTACLES: Aabb[] = FURNITURE.filter((piece) => onFloor(piece) && piece.kind !== "chair").map(footprint);

export const FIRST_PERSON_OBSTACLES: Aabb[] = FURNITURE.filter(onFloor).map(footprint);
