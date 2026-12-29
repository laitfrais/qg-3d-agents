"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WALL_BOXES, pointInAabb, pointWalkableBase, ZONE_FOCUS } from "@/lib/building-plan";
import { FIRST_PERSON_OBSTACLES } from "@/lib/furniture-plan";
import { getRuntime } from "@/lib/office-sim";
import { useQgStore, type CameraMode } from "@/lib/store";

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

function blocked(x: number, z: number): boolean {
  if (!pointWalkableBase(x, z)) return true;
  const boxes = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES];
  return boxes.some((box) => pointInAabb(x, z, box, 0.28));
}

export function CameraRig() {
  const mode = useQgStore((state) => state.cameraMode);
  return mode === "fpv" ? <FirstPersonCamera /> : <PresetCamera />;
}

function PresetCamera() {
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  const mode = useQgStore((state) => state.cameraMode);
  const selected = useQgStore((state) => state.selectedAgentId);
  const focusZone = useQgStore((state) => state.focusZone);
  const goalPos = useRef(new THREE.Vector3(...PRESETS.desk.position));
  const goalTarget = useRef(new THREE.Vector3(...PRESETS.desk.target));
  const settled = useRef(false);
  const lastKey = useRef("");

  useEffect(() => {
    const preset = PRESETS[mode === "fpv" ? "desk" : mode];
    camera.position.set(...preset.position);
    camera.lookAt(...preset.target);
  }, [camera, mode]);

  useFrame((_, dt) => {
    const presetMode = mode === "fpv" ? "desk" : mode;
    const preset = PRESETS[presetMode];
    // The desk is a fixed shot: nothing (cursor, selection, drag) moves the head.
    if (presetMode === "desk") {
      camera.position.set(...preset.position);
      camera.lookAt(...preset.target);
      return;
    }
    const focusKey = `${presetMode}:${selected ?? ""}:${focusZone ?? ""}`;
    if (focusKey !== lastKey.current) {
      lastKey.current = focusKey;
      settled.current = false;
    }

    if (selected) {
      const runtime = getRuntime(selected);
      if (runtime?.visible) {
        goalTarget.current.set(runtime.x, 0.9, runtime.z);
        goalPos.current.set(runtime.x + 4.2, 5.2, runtime.z + 4.6);
      }
    } else if (focusZone && ZONE_FOCUS[focusZone] && presetMode !== "command") {
      const focus = ZONE_FOCUS[focusZone];
      goalTarget.current.set(focus.x, 0.6, focus.z);
      goalPos.current.set(focus.x + 6.4, 7.2, focus.z + 7.1);
    } else {
      goalPos.current.set(...preset.position);
      goalTarget.current.set(...preset.target);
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
      maxDistance={40}
      target={PRESETS[mode === "fpv" ? "desk" : mode].target}
    />
  );
}

function FirstPersonCamera() {
  const { camera, gl } = useThree();
  const yaw = useRef(0);
  const pitch = useRef(-0.04);
  const pos = useRef(new THREE.Vector3(0.9, 1.6, 0.35));
  const vel = useRef({ x: 0, z: 0 });
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });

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
      if (event.button !== 0) return;
      dragging.current = true;
      lastPointer.current = { x: event.clientX, y: event.clientY };
    };
    const pointerUp = () => {
      dragging.current = false;
    };
    const click = (event: MouseEvent) => {
      if (event.detail > 1) return;
      if (document.pointerLockElement !== gl.domElement) void gl.domElement.requestPointerLock();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    window.addEventListener("mousemove", move);
    window.addEventListener("pointerup", pointerUp);
    gl.domElement.addEventListener("pointerdown", pointerDown);
    gl.domElement.addEventListener("dblclick", click);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("pointerup", pointerUp);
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
    let forward = (moves.has("forward") ? 1 : 0) - (moves.has("back") ? 1 : 0);
    let strafe = (moves.has("right") ? 1 : 0) - (moves.has("left") ? 1 : 0);
    const length = Math.hypot(forward, strafe) || 1;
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
