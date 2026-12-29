"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { WALL_BOXES, pointInAabb, ZONE_FOCUS } from "@/lib/building-plan";
import { FIRST_PERSON_OBSTACLES } from "@/lib/office-plan";
import { getRuntime } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";

const keys = new Set<string>();

function blocked(x: number, z: number): boolean {
  const boxes = [...WALL_BOXES, ...FIRST_PERSON_OBSTACLES];
  return boxes.some((box) => pointInAabb(x, z, box, 0.28));
}

export function CameraRig() {
  const mode = useQgStore((state) => state.cameraMode);
  return mode === "fpv" ? <FirstPersonCamera /> : <AerialCamera />;
}

function AerialCamera() {
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();
  const selected = useQgStore((state) => state.selectedAgentId);
  const focusZone = useQgStore((state) => state.focusZone);
  const goal = useRef(new THREE.Vector3(0, 0.4, -0.4));
  const camGoal = useRef(new THREE.Vector3(6.4, 7.6, 7.2));
  const lastFocus = useRef<string | null>("leo");
  const settling = useRef(true);

  useEffect(() => {
    camera.position.set(6.4, 7.6, 7.2);
    camera.lookAt(0, 0.4, -0.4);
  }, [camera]);

  useFrame((_, dt) => {
    const orbit = controls.current;
    if (!orbit) return;
    const focusKey = selected ?? focusZone ?? "overview";
    if (selected) {
      const runtime = getRuntime(selected);
      if (runtime?.visible) goal.current.set(runtime.x, 0.8, runtime.z);
    } else if (focusZone && ZONE_FOCUS[focusZone]) {
      goal.current.set(ZONE_FOCUS[focusZone].x, 0.5, ZONE_FOCUS[focusZone].z);
    } else {
      goal.current.set(0, 0.4, 1.5);
    }

    if (focusKey !== lastFocus.current) {
      lastFocus.current = focusKey;
      settling.current = true;
      const tight = focusZone === "leo" && !selected;
      const dist = tight ? 8.2 : selected ? 9 : focusZone ? 12 : 28;
      camGoal.current.set(goal.current.x + dist * 0.72, tight ? 7.4 : dist * 0.72, goal.current.z + dist * 0.78);
    }

    const blend = 1 - Math.exp(-dt * 3);
    orbit.target.lerp(goal.current, blend);
    if (settling.current) {
      camera.position.lerp(camGoal.current, blend * 0.85);
      if (camera.position.distanceTo(camGoal.current) < 0.08) settling.current = false;
    }
    orbit.update();
  });

  return (
    <OrbitControls
      ref={controls}
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={5}
      maxDistance={70}
      target={[0, 0.4, -0.4]}
    />
  );
}

function FirstPersonCamera() {
  const { camera, gl } = useThree();
  const yaw = useRef(Math.PI);
  const pitch = useRef(0);
  const pos = useRef(new THREE.Vector3(0, 1.65, 4.6));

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
    pos.current.y = 1.65;
    camera.position.copy(pos.current);
    const look = new THREE.Vector3(
      pos.current.x + Math.sin(yaw.current) * Math.cos(pitch.current),
      pos.current.y + Math.sin(pitch.current),
      pos.current.z + Math.cos(yaw.current) * Math.cos(pitch.current),
    );
    camera.lookAt(look);
  });

  return null;
}
