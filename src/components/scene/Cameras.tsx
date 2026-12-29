"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WALL_BOXES, pointInAabb, ZONE_FOCUS } from "@/lib/building-plan";
import { FIRST_PERSON_OBSTACLES } from "@/lib/office-plan";
import { getRuntime } from "@/lib/office-sim";
import { useQgStore, type CameraMode } from "@/lib/store";

const keys = new Set<string>();

const PRESETS: Record<Exclude<CameraMode, "fpv">, { position: [number, number, number]; target: [number, number, number]; fov: number }> = {
  desk: { position: [-0.08, 1.7, -3.58], target: [0.02, 0.74, 0.35], fov: 54 },
  rooms: { position: [0.4, 12.2, 10.4], target: [0, 0.4, -1.0], fov: 44 },
  openspace: { position: [0.2, 5.2, 8.8], target: [0, 0.8, 2.4], fov: 48 },
  command: { position: [0, 15, 9.5], target: [0, 0.4, -0.8], fov: 42 },
};

function blocked(x: number, z: number): boolean {
  const boxes = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES];
  return boxes.some((box) => pointInAabb(x, z, box, 0.28));
}

export function CameraRig() {
  const mode = useQgStore((state) => state.cameraMode);
  return mode === "fpv" ? <FirstPersonCamera /> : <PresetCamera />;
}

function PresetCamera() {
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const { camera, gl } = useThree();
  const mode = useQgStore((state) => state.cameraMode);
  const parallax = useQgStore((state) => state.parallax);
  const selected = useQgStore((state) => state.selectedAgentId);
  const focusZone = useQgStore((state) => state.focusZone);
  const pointer = useRef({ x: 0, y: 0 });
  const goalPos = useRef(new THREE.Vector3(...PRESETS.desk.position));
  const goalTarget = useRef(new THREE.Vector3(...PRESETS.desk.target));
  const settled = useRef(false);
  const lastKey = useRef("");

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const rect = gl.domElement.getBoundingClientRect();
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.current.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    };
    gl.domElement.addEventListener("pointermove", onMove);
    return () => gl.domElement.removeEventListener("pointermove", onMove);
  }, [gl]);

  useEffect(() => {
    const preset = PRESETS[mode === "fpv" ? "desk" : mode];
    camera.position.set(...preset.position);
    camera.lookAt(...preset.target);
  }, [camera, mode]);

  useFrame((_, dt) => {
    const presetMode = mode === "fpv" ? "desk" : mode;
    const preset = PRESETS[presetMode];
    const focusKey = `${presetMode}:${selected ?? ""}:${focusZone ?? ""}`;
    if (focusKey !== lastKey.current) {
      lastKey.current = focusKey;
      settled.current = false;
    }

    if (selected && presetMode !== "desk") {
      const runtime = getRuntime(selected);
      if (runtime?.visible) {
        goalTarget.current.set(runtime.x, 0.9, runtime.z);
        goalPos.current.set(runtime.x + 4.2, 5.2, runtime.z + 4.6);
      }
    } else if (focusZone && ZONE_FOCUS[focusZone] && presetMode !== "desk" && presetMode !== "command") {
      const focus = ZONE_FOCUS[focusZone];
      goalTarget.current.set(focus.x, 0.6, focus.z);
      goalPos.current.set(focus.x + 6.4, 7.2, focus.z + 7.1);
    } else {
      goalPos.current.set(...preset.position);
      goalTarget.current.set(...preset.target);
    }

    if (presetMode === "desk" && parallax) {
      goalPos.current.x += pointer.current.x * 0.18;
      goalPos.current.y += -pointer.current.y * 0.08;
      goalTarget.current.x += pointer.current.x * 0.35;
      goalTarget.current.y += -pointer.current.y * 0.12;
    }

    const blend = 1 - Math.exp(-dt * (settled.current ? 4 : 3.2));
    if (!settled.current || presetMode === "desk") {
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

  const orbit = mode !== "desk";
  return (
    <OrbitControls
      ref={controls}
      enabled={orbit}
      enableDamping
      dampingFactor={0.08}
      enablePan={orbit}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={4}
      maxDistance={28}
      target={PRESETS[mode === "fpv" ? "desk" : mode].target}
    />
  );
}

function FirstPersonCamera() {
  const { camera, gl } = useThree();
  const yaw = useRef(0);
  const pitch = useRef(-0.08);
  const pos = useRef(new THREE.Vector3(0, 1.55, -2.7));

  useEffect(() => {
    camera.position.copy(pos.current);
    const onKey = (event: KeyboardEvent, down: boolean) => {
      keys[down ? "add" : "delete"](event.key.toLowerCase());
    };
    const down = (event: KeyboardEvent) => onKey(event, true);
    const up = (event: KeyboardEvent) => onKey(event, false);
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement !== gl.domElement) return;
      yaw.current -= event.movementX * 0.0022;
      pitch.current = Math.max(-1.2, Math.min(1.2, pitch.current - event.movementY * 0.0022));
    };
    const click = () => {
      void gl.domElement.requestPointerLock();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousemove", move);
    gl.domElement.addEventListener("click", click);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousemove", move);
      gl.domElement.removeEventListener("click", click);
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, [camera, gl]);

  useFrame((_, dt) => {
    const speed = 3.4;
    let forward = 0;
    let strafe = 0;
    if (keys.has("z") || keys.has("w") || keys.has("arrowup")) forward += 1;
    if (keys.has("s") || keys.has("arrowdown")) forward -= 1;
    if (keys.has("q") || keys.has("a") || keys.has("arrowleft")) strafe -= 1;
    if (keys.has("d") || keys.has("arrowright")) strafe += 1;
    const sin = Math.sin(yaw.current);
    const cos = Math.cos(yaw.current);
    const dx = (sin * forward + cos * strafe) * speed * dt;
    const dz = (cos * forward - sin * strafe) * speed * dt;
    const nextX = pos.current.x + dx;
    const nextZ = pos.current.z + dz;
    if (!blocked(nextX, pos.current.z)) pos.current.x = nextX;
    if (!blocked(pos.current.x, nextZ)) pos.current.z = nextZ;
    pos.current.y = 1.55;
    camera.position.copy(pos.current);
    camera.lookAt(
      pos.current.x + Math.sin(yaw.current) * Math.cos(pitch.current),
      pos.current.y + Math.sin(pitch.current),
      pos.current.z + Math.cos(yaw.current) * Math.cos(pitch.current),
    );
  });

  return null;
}
