"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { BUILDING, WALL_BOXES, pointInAabb, pointWalkableBase, ZONE_FOCUS } from "@/lib/building-plan";
import { FIRST_PERSON_OBSTACLES } from "@/lib/furniture-plan";
import { joystick } from "@/lib/joystick";
import { getExtraSolids } from "@/lib/nav-grid";
import { getRuntime } from "@/lib/office-sim";
import { teamMemberKey } from "@/lib/team";
import { assignTeamSlots } from "@/lib/team-slots";
import { useQgStore, type CameraMode } from "@/lib/store";
import { TOUCH_QUERY, useIsMobile } from "@/lib/use-mobile";

type Move = "forward" | "back" | "left" | "right" | "run";

/*
 * Physical keys first (event.code): KeyW/A/S/D are Z/Q/S/D on an AZERTY board.
 * The typed letter is the fallback for layouts that move those letters around.
 */
const MOVE_BY_CODE: Record<string, Move> = {
  ArrowUp: "forward", KeyW: "forward",
  ArrowDown: "back", KeyS: "back",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ShiftLeft: "run", ShiftRight: "run",
};
const MOVE_BY_KEY: Record<string, Move> = { z: "forward", w: "forward", s: "back", q: "left", a: "left", d: "right" };

/** Keys currently held, by physical key, so a keyup always releases its keydown. */
const held = new Map<string, Move>();

const PRESETS: Record<Exclude<CameraMode, "fpv">, { position: [number, number, number]; target: [number, number, number]; fov: number }> = {
  desk: { position: [-0.08, 1.7, -3.58], target: [0.02, 0.66, 0.35], fov: 54 },
  openspace: { position: [0.2, 20.5, 18], target: [0, 0, 1.0], fov: 42 },
  command: { position: [0, 15, 9.5], target: [0, 0.4, -0.8], fov: 42 },
};

type Preset = (typeof PRESETS)["desk"];

/** Rooms where the human team sits in rows facing its lead. */
const PROJECT_ROOMS = new Set(["palajava", "bedrock"]);

/** Distance from the target at which the whole building fits, seen along `direction`. */
function fitDistance(target: THREE.Vector3, direction: THREE.Vector3, fov: number, width: number, height: number): number {
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right);
  // Keeps clear of the top bar and the bottom navigation.
  const limitX = tanV * (width / height) * 0.97;
  const limitY = tanV * Math.max(0.5, 1 - 140 / height);
  const corner = new THREE.Vector3();
  let distance = 0;
  for (const x of [BUILDING.minX, BUILDING.maxX]) {
    for (const y of [0, BUILDING.wallH]) {
      for (const z of [BUILDING.minZ, BUILDING.maxZ]) {
        corner.set(x, y, z).sub(target);
        const reach = Math.max(Math.abs(corner.dot(right)) / limitX, Math.abs(corner.dot(up)) / limitY);
        distance = Math.max(distance, reach + corner.dot(direction));
      }
    }
  }
  return distance;
}

/** The camera presets, reframed for phones and upright screens. Wide desktop views keep PRESETS. */
function framing(mode: keyof typeof PRESETS, width: number, height: number, mobile: boolean): Preset {
  const preset = PRESETS[mode];
  const portrait = width < height;
  if (!mobile && !portrait) return preset;
  const target = new THREE.Vector3(...preset.target);
  const offset = new THREE.Vector3(...preset.position).sub(target);
  if (mode === "desk") {
    // Upright: a step back and a taller view, so the desk and its visitor keep their sides.
    if (portrait) offset.multiplyScalar(1.18);
    const position = offset.add(target).toArray();
    // Looking a little higher brings the desk down, closer to the thumbs.
    if (portrait) return { fov: 71, position, target: [target.x, 0.98, target.z] };
    return { ...preset, fov: 58, position };
  }
  const fov = portrait ? 56 : preset.fov;
  // Steeper when upright: the floor plan then fills more of the height.
  if (portrait) offset.y *= 1.5;
  const direction = offset.normalize();
  const distance = fitDistance(target, direction, fov, width, height);
  return { ...preset, fov, position: direction.multiplyScalar(distance).add(target).toArray() };
}

function setFov(camera: THREE.Camera, fov: number) {
  const lens = camera as THREE.PerspectiveCamera;
  lens.fov = fov;
  lens.updateProjectionMatrix();
}

function blocked(x: number, z: number): boolean {
  if (!pointWalkableBase(x, z)) return true;
  const boxes = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES, ...getExtraSolids()];
  return boxes.some((box) => pointInAabb(x, z, box, 0.28));
}

export function CameraRig() {
  const mode = useQgStore((state) => state.cameraMode);
  return mode === "fpv" ? <FirstPersonCamera /> : <PresetCamera />;
}

function PresetCamera() {
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const { camera, size } = useThree();
  const mobile = useIsMobile();
  const portrait = size.width < size.height;
  const mode = useQgStore((state) => state.cameraMode);
  const selected = useQgStore((state) => state.selectedAgentId);
  const focusZone = useQgStore((state) => state.focusZone);
  const teamKey = useQgStore((state) => state.selectedTeamMemberKey);
  const goalPos = useRef(new THREE.Vector3(...PRESETS.desk.position));
  const goalTarget = useRef(new THREE.Vector3(...PRESETS.desk.target));
  const settled = useRef(false);
  const lastKey = useRef("");

  const { position, target, fov } = framing(mode === "fpv" ? "desk" : mode, size.width, size.height, mobile);

  useEffect(() => {
    const preset = PRESETS[mode === "fpv" ? "desk" : mode];
    camera.position.set(...preset.position);
    camera.lookAt(...preset.target);
  }, [camera, mode]);

  // The walking view keeps its own angle: give it back on the way out.
  useEffect(() => {
    if (!mobile && !portrait) return;
    const before = (camera as THREE.PerspectiveCamera).fov;
    setFov(camera, fov);
    return () => setFov(camera, before);
  }, [camera, fov, mobile, portrait]);

  useFrame((_, dt) => {
    const presetMode = mode === "fpv" ? "desk" : mode;
    // The desk is a fixed shot: nothing (cursor, selection, drag) moves the head.
    if (presetMode === "desk") {
      camera.position.set(...position);
      camera.lookAt(...target);
      return;
    }
    const focusKey = `${presetMode}:${selected ?? ""}:${focusZone ?? ""}:${teamKey ?? ""}:${mobile || portrait ? `${size.width}x${size.height}` : ""}`;
    if (focusKey !== lastKey.current) {
      lastKey.current = focusKey;
      settled.current = false;
    }

    const members = teamKey ? useQgStore.getState().teamMembers : [];
    const member = members.find((item) => teamMemberKey(item) === teamKey);
    // No desk left for them: the room itself is framed by the branch below.
    const slot = member ? assignTeamSlots(members).get(teamKey!) : undefined;

    if (slot) {
      goalTarget.current.set(slot.seatX, 0.8, slot.seatZ);
      goalPos.current.set(slot.seatX + 2.2, 3.6, slot.seatZ + 3.4);
    } else if (selected) {
      const runtime = getRuntime(selected);
      if (runtime?.visible) {
        goalTarget.current.set(runtime.x, 0.9, runtime.z);
        // Upright screens stand further off: there is little width.
        const back = portrait ? 1.6 : 1;
        goalPos.current.set(runtime.x + 4.2 * back, 0.9 + 4.3 * back, runtime.z + 4.6 * back);
      }
    } else if (focusZone && ZONE_FOCUS[focusZone] && presetMode !== "command") {
      const focus = ZONE_FOCUS[focusZone];
      goalTarget.current.set(focus.x, 0.6, focus.z);
      const back = portrait ? 1.6 : 1;
      // Project rooms are seen square on and from higher up: the rows read as
      // rows, and no side wall cuts through them.
      const [dx, dy, dz] = PROJECT_ROOMS.has(focusZone) ? [0, 9.8, 4.8] : [6.4, 6.6, 7.1];
      goalPos.current.set(focus.x + dx * back, 0.6 + dy * back, focus.z + dz * back);
    } else {
      goalPos.current.set(...position);
      goalTarget.current.set(...target);
    }

    const blend = 1 - Math.exp(-dt * (settled.current ? 4 : 3.2));
    if (!settled.current) {
      camera.position.lerp(goalPos.current, blend);
      if (camera.position.distanceTo(goalPos.current) < 0.04) settled.current = true;
    }
    const orbit = controls.current;
    if (orbit) {
      orbit.target.lerp(goalTarget.current, blend);
      orbit.update();
    } else {
      camera.lookAt(goalTarget.current);
    }
  });

  // Not mounted at all on the desk, so no control can listen to the pointer there.
  if (mode === "desk") return null;
  return (
    <OrbitControls
      ref={controls}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={4}
      maxDistance={mobile || portrait ? 100 : 40}
      rotateSpeed={mobile ? 0.7 : 1}
      target={PRESETS[mode === "fpv" ? "desk" : mode].target}
    />
  );
}

function FirstPersonCamera() {
  const { camera, gl } = useThree();
  // Phones and tablets start back and to the side of the queue, facing Léo's desk,
  // so nobody stands between the camera and what it looks at.
  const touchStart = typeof window !== "undefined" && window.matchMedia(TOUCH_QUERY).matches;
  const yaw = useRef(touchStart ? 2.78 : 0);
  const pitch = useRef(-0.04);
  const pos = useRef(touchStart ? new THREE.Vector3(-1.5, 1.6, 3.8) : new THREE.Vector3(0.9, 1.6, 0.35));
  const vel = useRef({ x: 0, z: 0 });
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  /** The finger that turns the head; another one may hold the joystick. */
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  const pointerType = useRef("mouse");

  useEffect(() => {
    // Development only: ?x=&z=&yaw= chooses where the walk starts, for screenshots.
    const query = new URLSearchParams(window.location.search);
    const [x, z, turn] = ["x", "z", "yaw"].map((name) => Number.parseFloat(query.get(name) ?? ""));
    if (Number.isFinite(x) && Number.isFinite(z) && !blocked(x, z)) pos.current.set(x, 1.6, z);
    if (Number.isFinite(turn)) yaw.current = turn;
    camera.position.copy(pos.current);
    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const { target } = event;
      if (target instanceof Element && target.closest("input, textarea, [contenteditable='true']")) return;
      const move = MOVE_BY_CODE[event.code] ?? MOVE_BY_KEY[event.key.toLowerCase()];
      if (event.code.startsWith("Arrow") || event.key === " ") event.preventDefault();
      if (move) held.set(event.code || event.key.toLowerCase(), move);
    };
    const up = (event: KeyboardEvent) => {
      held.delete(event.code || event.key.toLowerCase());
    };
    const release = () => held.clear();
    const look = (dx: number, dy: number) => {
      yaw.current -= dx * 0.0024;
      pitch.current = Math.max(-1.15, Math.min(1.15, pitch.current - dy * 0.0024));
    };
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement === gl.domElement) {
        look(event.movementX, event.movementY);
        return;
      }
      if (!dragging.current) return;
      look(event.clientX - lastPointer.current.x, event.clientY - lastPointer.current.y);
      lastPointer.current = { x: event.clientX, y: event.clientY };
    };
    const pointerDown = (event: PointerEvent) => {
      pointerType.current = event.pointerType;
      if (event.button !== 0) return;
      if (event.pointerType !== "mouse") {
        finger.current ??= { id: event.pointerId, x: event.clientX, y: event.clientY };
        return;
      }
      dragging.current = true;
      lastPointer.current = { x: event.clientX, y: event.clientY };
    };
    const pointerMove = (event: PointerEvent) => {
      const touch = finger.current;
      if (!touch || touch.id !== event.pointerId) return;
      // A finger travels less than a mouse: turn a little faster.
      look((event.clientX - touch.x) * 1.8, (event.clientY - touch.y) * 1.8);
      touch.x = event.clientX;
      touch.y = event.clientY;
    };
    const pointerUp = (event: PointerEvent) => {
      if (finger.current?.id === event.pointerId) finger.current = null;
      if (event.pointerType === "mouse") dragging.current = false;
    };
    const click = (event: MouseEvent) => {
      if (event.detail > 1) return;
      if (pointerType.current !== "mouse" || window.matchMedia(TOUCH_QUERY).matches) return;
      if (document.pointerLockElement !== gl.domElement) void gl.domElement.requestPointerLock();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    window.addEventListener("mousemove", move);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", pointerUp);
    window.addEventListener("pointermove", pointerMove);
    gl.domElement.addEventListener("pointerdown", pointerDown);
    gl.domElement.addEventListener("dblclick", click);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", pointerUp);
      window.removeEventListener("pointermove", pointerMove);
      gl.domElement.removeEventListener("pointerdown", pointerDown);
      gl.domElement.removeEventListener("dblclick", click);
      if (document.pointerLockElement) document.exitPointerLock();
      held.clear();
      useQgStore.getState().setWalkNearby(null);
    };
  }, [camera, gl]);

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    const moves = new Set(held.values());
    let forward = (moves.has("forward") ? 1 : 0) - (moves.has("back") ? 1 : 0) - joystick.y;
    let strafe = (moves.has("right") ? 1 : 0) - (moves.has("left") ? 1 : 0) + joystick.x;
    // Never faster than one step; a half-pushed stick walks slowly.
    const length = Math.max(1, Math.hypot(forward, strafe));
    forward /= length;
    strafe /= length;
    const running = moves.has("run");
    const maxSpeed = running ? 4.8 : 2.5;
    const sin = Math.sin(yaw.current);
    const cos = Math.cos(yaw.current);
    // Forward is (sin, cos), so the camera's right (forward x up) is (-cos, sin).
    const wishX = (sin * forward - cos * strafe) * maxSpeed;
    const wishZ = (cos * forward + sin * strafe) * maxSpeed;
    const blend = 1 - Math.exp(-step * 10);
    vel.current.x += (wishX - vel.current.x) * blend;
    vel.current.z += (wishZ - vel.current.z) * blend;
    const nextX = pos.current.x + vel.current.x * step;
    const nextZ = pos.current.z + vel.current.z * step;
    if (!blocked(nextX, pos.current.z)) pos.current.x = nextX;
    else vel.current.x = 0;
    if (!blocked(pos.current.x, nextZ)) pos.current.z = nextZ;
    else vel.current.z = 0;
    pos.current.y = 1.6;
    camera.position.copy(pos.current);
    camera.lookAt(
      pos.current.x + Math.sin(yaw.current) * Math.cos(pitch.current),
      pos.current.y + Math.sin(pitch.current),
      pos.current.z + Math.cos(yaw.current) * Math.cos(pitch.current),
    );

    let nearest: string | null = null;
    let best = 2.3;
    for (const agent of useQgStore.getState().agents) {
      const runtime = getRuntime(agent.id);
      if (!runtime?.visible) continue;
      const dist = Math.hypot(runtime.x - pos.current.x, runtime.z - pos.current.z);
      if (dist < best) {
        best = dist;
        nearest = agent.id;
      }
    }
    useQgStore.getState().setWalkNearby(nearest);
  });

  return null;
}
