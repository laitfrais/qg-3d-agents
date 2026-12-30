import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { BUILDING, DOORWAYS, WALL_BOXES, ZONE_BOUNDS, ZONE_LABELS, pointInAabb, pointWalkableBase, type Aabb } from "../src/lib/building-plan";
import { DECOR, FIRST_PERSON_OBSTACLES, FURNITURE, MODEL_SIZE, deskSet, footprint, onFloor, type Furnishing, type ModelName } from "../src/lib/furniture-plan";
import { getNavGrid } from "../src/lib/nav-grid";
import { BREAK_SPOTS, DESKS, MAILBOXES, MEETING_SLOTS, SPEAK_SLOT, WAIT_SLOTS } from "../src/lib/office-plan";
import { findPath } from "../src/lib/pathfinding";
import { SEED_WORLD } from "../src/lib/seed-world";
import { getRuntime, markAnswered, setLiveReader, setWorldReady, tickOffice, type LiveView } from "../src/lib/office-sim";

const failures: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};

/** Real geometry: size of each model, and which side its backrest is on. */
async function checkModels() {
  Object.assign(globalThis, { self: globalThis });
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // Texture decoding needs a browser; only the geometry matters here.
  const quiet = console.error;
  console.error = () => {};
  for (const name of Object.keys(MODEL_SIZE) as ModelName[]) {
    const file = readFileSync(new URL(`../public/models/furniture/${name}.glb`, import.meta.url));
    const data = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
    const { scene } = await loader.parseAsync(data, "");
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene, true);
    const size = box.getSize(new THREE.Vector3()).toArray();
    check(size.every((value, i) => Math.abs(value - MODEL_SIZE[name][i]) < 0.003), `${name}: MODEL_SIZE differs from the GLB (${size})`);
    if (!["chairdesk", "kaykit-chair", "loungesofa", "loungechair"].includes(name)) continue;
    const middle = box.getCenter(new THREE.Vector3());
    let top = 0;
    let count = 0;
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const points = mesh.geometry.attributes.position;
      const vertex = new THREE.Vector3();
      for (let i = 0; i < points.count; i += 1) {
        vertex.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld);
        if (vertex.y < box.min.y + size[1] * 0.75) continue;
        top += vertex.z - middle.z;
        count += 1;
      }
    });
    check(count > 0 && top / count < -0.02, `${name}: backrest is not on -Z, rotations would be wrong`);
  }
  console.error = quiet;
}

const forward = (piece: { rotY: number }) => ({ x: Math.sin(piece.rotY), z: Math.cos(piece.rotY) });

/** Cosine between the way a piece faces and the direction to a point. */
function facing(piece: Furnishing, x: number, z: number): number {
  const f = forward(piece);
  return (f.x * (x - piece.x) + f.z * (z - piece.z)) / Math.hypot(x - piece.x, z - piece.z);
}

function checkDesks() {
  for (const slot of DESKS) {
    const [desk, chair, screen, keys] = deskSet(slot);
    for (const piece of [desk, chair, screen, keys]) {
      check(FURNITURE.some((item) => item.id === piece.id && item.x === piece.x && item.z === piece.z), `${piece.id}: not the derived piece`);
    }
    const front = forward(desk);
    const ahead = (chair.x - desk.x) * front.x + (chair.z - desk.z) * front.z;
    const aside = Math.abs((chair.x - desk.x) * front.z - (chair.z - desk.z) * front.x);
    check(ahead > 0.6 && ahead < 0.8 && aside < 0.01, `${chair.id}: not tucked in front of its desk (${ahead}, ${aside})`);
    check(chair.x === slot.seatX && chair.z === slot.seatZ, `${chair.id}: not on the seat the agent uses`);
    check(facing(chair, desk.x, desk.z) > 0.99, `${chair.id}: does not face its desk`);
    check(facing(screen, chair.x, chair.z) > 0.99, `${screen.id}: does not face the seat`);
    check((screen.x - desk.x) * front.x + (screen.z - desk.z) * front.z < 0, `${screen.id}: not at the back of the desk`);
    for (const piece of [screen, keys]) {
      const box = footprint(piece);
      const top = footprint(desk);
      check(box.minX >= top.minX && box.maxX <= top.maxX && box.minZ >= top.minZ && box.maxZ <= top.maxZ, `${piece.id}: hangs off its desk`);
    }
  }
}

const overlap = (a: Aabb, b: Aabb) =>
  Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 0.001 && Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 0.001;

function checkPlacement() {
  const ids = new Set(FURNITURE.map((piece) => piece.id));
  check(ids.size === FURNITURE.length, "duplicate furniture ids");
  const floor = FURNITURE.filter(onFloor);
  floor.forEach((piece, i) => {
    const box = footprint(piece);
    for (const wall of WALL_BOXES) check(!overlap(box, wall), `${piece.id} intersects wall ${wall.id}`);
    for (const other of floor.slice(i + 1)) check(!overlap(box, footprint(other)), `${piece.id} intersects ${other.id}`);
  });
  for (const piece of FURNITURE) {
    const box = footprint(piece);
    const room = ZONE_BOUNDS[piece.room];
    check(Boolean(room), `${piece.id}: unknown room ${piece.room}`);
    if (!room) continue;
    // The corridor zone spans the whole floor between the rooms: use the central one.
    const bounds = piece.room === "corridor" ? { minX: -12.65, maxX: 12.65, minZ: 2.95, maxZ: 4.65 } : room;
    // Room bounds sit up to 0.3 inside the wall faces.
    const slack = 0.31;
    check(
      box.minX >= bounds.minX - slack && box.maxX <= bounds.maxX + slack && box.minZ >= bounds.minZ - slack && box.maxZ <= bounds.maxZ + slack,
      `${piece.id}: outside room ${piece.room}`,
    );
    check(Math.abs(box.minX) <= BUILDING.maxX && box.maxX <= BUILDING.maxX, `${piece.id}: outside the building`);
  }
}

/** No waiting room, no new room, and each room in its place on the three rows. */
function checkRooms() {
  const labels = Object.values(ZONE_LABELS).join(" | ");
  check(!/antichambre|salle d.attente/i.test(labels), "the waiting room still has a label");
  check(!("direction" in ZONE_BOUNDS) && !("direction" in ZONE_LABELS), "the waiting room is still a room");
  check(!DOORWAYS.some((door) => door.rooms.includes("direction")), "a door still opens on the waiting room");
  check(!FURNITURE.some((piece) => piece.room === "direction" || piece.id.startsWith("dir-")), "waiting room furniture remains");
  const rows: Array<[string, string[]]> = [
    ["north", ["palajava", "recube", "bedrock"]],
    ["middle", ["perso", "leo", "vilaoui"]],
    ["south", ["pause", "meeting", "detente"]],
  ];
  const rowZ: Record<string, [number, number]> = { north: [-12.6, -6.8], middle: [-5.4, 2.8], south: [4.8, 10.8] };
  for (const [name, rooms] of rows) {
    const [minZ, maxZ] = rowZ[name];
    rooms.forEach((id, column) => {
      const room = ZONE_BOUNDS[id];
      check(room.minZ >= minZ && room.maxZ <= maxZ, `${id}: not in the ${name} row`);
      const x = (room.minX + room.maxX) / 2;
      // West, centre, east.
      check(column === 0 ? x < -5.2 : column === 1 ? Math.abs(x) < 0.1 : x > 5.2, `${id}: wrong place in the ${name} row`);
    });
  }
  const expected = [...rows.flatMap(([, rooms]) => rooms), "waiting", "corridor"].sort().join();
  check(Object.keys(ZONE_BOUNDS).sort().join() === expected, "a room was added or removed");
  for (const screen of SEED_WORLD.screens) {
    const id = screen.id === "scr-agenda" ? "meeting" : screen.zoneId;
    const room = ZONE_BOUNDS[id];
    check(pointInAabb(screen.x, screen.z, room, 0.3), `${screen.id}: not in room ${id}`);
  }
  for (const slot of DESKS) {
    const room = ZONE_BOUNDS[slot.room];
    check(Boolean(room) && pointInAabb(slot.seatX, slot.seatZ, room), `${slot.id}: seat outside room ${slot.room}`);
  }
  const chef = DESKS.find((slot) => slot.id === "direction-01")!;
  const hector = DESKS.find((slot) => slot.id === "leo-hector")!;
  check(chef.zoneId === "direction" && chef.room === "leo" && chef.x === -hector.x && chef.z === hector.z, "Chef de cabinet is not opposite Hector");
}

/** Plays the simulation: every change after the first look is a walk, never a jump. */
function checkWalking() {
  const grid = getNavGrid();
  for (const slot of DESKS) {
    const path = findPath(slot.seatX, slot.seatZ, SPEAK_SLOT.x, SPEAK_SLOT.z, grid);
    check(path.length > 0 && Math.hypot(path[path.length - 1].x - SPEAK_SLOT.x, path[path.length - 1].z - SPEAK_SLOT.z) < 0.3, `${slot.id}: cannot reach Léo`);
  }
  const live = new Map<string, LiveView>();
  const working = (): LiveView => ({ status: "working", observedAt: new Date().toISOString(), needsInput: false });
  for (const agent of SEED_WORLD.agents) live.set(agent.id, working());
  setLiveReader((id) => live.get(id)!);
  setWorldReady(() => true);
  const dt = 1 / 30;
  let now = new Date("2026-03-02T10:00:00").getTime();
  const last = new Map<string, { x: number; z: number }>();
  let worst = 0;
  const inWall: string[] = [];
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += dt) {
      now += dt * 1000;
      tickOffice(dt, now);
      for (const agent of SEED_WORLD.agents) {
        const runtime = getRuntime(agent.id)!;
        const before = last.get(agent.id);
        if (before) worst = Math.max(worst, Math.hypot(runtime.x - before.x, runtime.z - before.z));
        last.set(agent.id, { x: runtime.x, z: runtime.z });
        if (WALL_BOXES.some((box) => pointInAabb(runtime.x, runtime.z, box))) inWall.push(agent.name);
      }
    }
  };
  run(1);
  const [first, second, third] = SEED_WORLD.agents.filter((agent) => ["perso-01", "bedrock-ng-01", "direction-01"].includes(agent.deskSlot));
  const ask = (id: string) => live.set(id, { status: "needs_input", observedAt: new Date(now).toISOString(), needsInput: true });
  ask(first.id);
  run(0.6);
  ask(second.id);
  // A pending file alone also sends its author to the queue.
  live.set(third.id, { ...working(), pendingValidations: ["file-1"] });
  run(1);
  check(getRuntime(first.id)!.pose === "walk", "an agent needing Léo does not walk");
  run(30);
  const at = (id: string, spot: { x: number; z: number }) => Math.hypot(getRuntime(id)!.x - spot.x, getRuntime(id)!.z - spot.z) < 0.01;
  check(at(first.id, SPEAK_SLOT) && getRuntime(first.id)!.pose === "stand", "first in line is not standing in front of Léo");
  const queued = [second.id, third.id].filter((id) => at(id, WAIT_SLOTS[0]) || at(id, WAIT_SLOTS[1]));
  check(queued.length === 2, "the others are not lined up behind");
  live.set(first.id, working());
  markAnswered(first.id);
  run(1);
  check(getRuntime(first.id)!.pose === "walk", "an answered agent does not walk back");
  live.set(second.id, working());
  live.set(third.id, working());
  run(30);
  for (const agent of [first, second, third]) {
    const slot = DESKS.find((item) => item.id === agent.deskSlot)!;
    check(at(agent.id, { x: slot.seatX, z: slot.seatZ }) && getRuntime(agent.id)!.pose === "sit", `${agent.name} is not back at the desk`);
  }
  check(worst <= 1.35 * dt + 1e-6, `someone jumped ${worst.toFixed(3)} m in one frame`);
  check(inWall.length === 0, `walked through a wall: ${[...new Set(inWall)]}`);
}

/** A sofa or armchair backs onto a wall or faces a coffee table. */
function checkLounge() {
  const tables = DECOR.filter((piece) => piece.kind === "coffee-table");
  for (const piece of DECOR.filter((item) => item.kind === "seat")) {
    const f = forward(piece);
    const table = tables.find((item) => item.room === piece.room && facing(piece, item.x, item.z) > 0.9 && Math.hypot(item.x - piece.x, item.z - piece.z) < 1.6);
    const half = (Math.abs(f.x) > 0.5 ? piece.width : piece.depth) / 2;
    const bx = piece.x - f.x * (half + 0.12);
    const bz = piece.z - f.z * (half + 0.12);
    const backed = WALL_BOXES.some((wall) => pointInAabb(bx, bz, wall));
    check(Boolean(table) || backed, `${piece.id}: floats mid-room (no wall behind, no table in front)`);
    check(Boolean(table), `${piece.id}: does not face a coffee table`);
  }
}

function checkPlan() {
  for (const door of DOORWAYS) {
    const [dx, dz] = door.alongZ ? [0, 1] : [1, 0];
    // The opening is free of wall over its whole width...
    for (const t of [-0.45, 0, 0.45]) {
      const x = door.x + dx * door.width * t;
      const z = door.z + dz * door.width * t;
      check(!WALL_BOXES.some((wall) => pointInAabb(x, z, wall)), `door ${door.id}: blocked by a wall`);
    }
    // ...and framed by wall on both sides.
    for (const side of [-1, 1]) {
      const x = door.x + dx * side * (door.width / 2 + 0.1);
      const z = door.z + dz * side * (door.width / 2 + 0.1);
      check(WALL_BOXES.some((wall) => pointInAabb(x, z, wall)), `door ${door.id}: no wall beside the opening`);
    }
    // Nothing stands on the threshold, on either side.
    const threshold: Aabb = {
      id: door.id,
      minX: door.x - (dx ? door.width / 2 - 0.1 : 0.7),
      maxX: door.x + (dx ? door.width / 2 - 0.1 : 0.7),
      minZ: door.z - (dz ? door.width / 2 - 0.1 : 0.7),
      maxZ: door.z + (dz ? door.width / 2 - 0.1 : 0.7),
    };
    for (const piece of FURNITURE.filter(onFloor)) {
      check(!overlap(threshold, footprint(piece)), `door ${door.id}: ${piece.id} stands in the way`);
    }
  }

  const grid = getNavGrid();
  const reach = (from: { x: number; z: number }, to: { x: number; z: number }) => {
    const path = findPath(from.x, from.z, to.x, to.z, grid);
    const end = path[path.length - 1];
    return Boolean(end) && Math.hypot(end.x - to.x, end.z - to.z) < 0.6;
  };
  const targets: Array<{ id: string; x: number; z: number }> = [
    ...DESKS.map((slot) => ({ id: `seat ${slot.id}`, x: slot.seatX, z: slot.seatZ })),
    ...Object.values(BREAK_SPOTS).flat(),
    ...WAIT_SLOTS,
    ...MEETING_SLOTS,
    ...Object.values(MAILBOXES).map((box) => ({ id: box.id, x: box.standX, z: box.standZ })),
    ...BREAK_SPOTS.exit,
    { id: "detente", x: 9, z: 7.6 },
    { id: "side corridor west", x: -11.8, z: -1.3 },
    { id: "side corridor east", x: 11.8, z: -1.3 },
  ];
  for (const target of targets) check(reach(SPEAK_SLOT, target), `no path from Léo's desk to ${target.id}`);
  // Nobody is asked to stand inside a wall or a piece of furniture.
  const solid = [...WALL_BOXES, ...FURNITURE.filter((piece) => onFloor(piece) && piece.kind !== "chair").map(footprint)];
  for (const spot of [SPEAK_SLOT, ...WAIT_SLOTS, ...MEETING_SLOTS, ...Object.values(BREAK_SPOTS).flat()]) {
    check(!solid.some((box) => pointInAabb(spot.x, spot.z, box, 0.2)), `${spot.id}: stands in something`);
  }
  // Each side corridor links the two corridors on its own.
  for (const x of [-11.8, 11.8]) {
    const path = findPath(x, -6.1, x, 3.8, grid);
    check(path.length > 0 && path.every((point) => Math.abs(point.x - x) < 1), `side corridor at x=${x} is a dead end`);
  }
}

/** Walk mode has its own collisions (chairs, wider body): flood fill from the start point. */
function checkWalkMode() {
  const step = 0.1;
  const boxes = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES];
  const free = (x: number, z: number) => pointWalkableBase(x, z) && !boxes.some((box) => pointInAabb(x, z, box, 0.28));
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [[9, 4]];
  while (queue.length > 0) {
    const [i, j] = queue.pop()!;
    const key = `${i},${j}`;
    if (seen.has(key) || !free(i * step, j * step)) continue;
    seen.add(key);
    queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  for (const room of Object.values(ZONE_BOUNDS)) {
    if (room.id === "waiting") continue;
    const entered = [...seen].some((key) => {
      const [i, j] = key.split(",").map(Number);
      return pointInAabb(i * step, j * step, room);
    });
    check(entered, `walk mode cannot enter ${room.id}`);
  }
  // Both sides of every doorway.
  for (const door of DOORWAYS) {
    for (const side of [-0.7, 0.7]) {
      const x = door.x + (door.alongZ ? side : 0);
      const z = door.z + (door.alongZ ? 0 : side);
      check(seen.has(`${Math.round(x / step)},${Math.round(z / step)}`), `walk mode cannot cross door ${door.id}`);
    }
  }
}

async function main() {
  await checkModels();
  checkRooms();
  checkDesks();
  checkPlacement();
  checkLounge();
  checkPlan();
  checkWalkMode();
  checkWalking();
  console.log(JSON.stringify({ desks: DESKS.length, furniture: FURNITURE.length, doors: DOORWAYS.length, failures: [...new Set(failures)] }, null, 2));
  if (failures.length > 0) process.exit(1);
}

void main();
