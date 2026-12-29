"use client";

/*
 * Visual-only wall rules for the cutaway ("dollhouse") overview. Collisions and
 * navigation keep using WALLS from building-plan untouched.
 */

import { useFrame } from "@react-three/fiber";
import type { ReactNode } from "react";
import * as THREE from "three";
import { create } from "zustand";
import { WALLS, type WallSeg } from "@/lib/building-plan";
import { useQgStore } from "@/lib/store";

export const CUT_HEIGHT = 1.05;
/** Outer facades on the camera side: a curb, so nothing hides the rooms behind. */
const LOWERED_HEIGHT = 0.35;
/** Far-side facade in the overview: tall enough to carry screens and logos. */
export const BACK_HEIGHT = 2.6;

const OUTWARD: Record<string, [number, number]> = {
  "outer-n": [0, -1],
  "outer-s": [0, 1],
  "outer-w": [-1, 0],
  "outer-e": [1, 0],
};

/** Ids of the facades currently between the camera and the rooms. */
const useFacades = create<{ lowered: string }>(() => ({ lowered: "outer-s" }));

export function useAerial(): boolean {
  return useQgStore((state) => state.cameraMode !== "fpv" && state.cameraMode !== "desk");
}

function heightFor(segment: WallSeg, aerial: boolean, lowered: string): number {
  if (!aerial) return segment.height;
  if (!segment.exterior) return CUT_HEIGHT;
  return lowered.includes(segment.id) ? LOWERED_HEIGHT : BACK_HEIGHT;
}

export function useWallHeights(): (segment: WallSeg) => number {
  const aerial = useAerial();
  const lowered = useFacades((state) => state.lowered);
  return (segment) => heightFor(segment, aerial, lowered);
}

const forward = new THREE.Vector3();

export function FacadeTracker() {
  useFrame(({ camera }) => {
    camera.getWorldDirection(forward);
    const length = Math.hypot(forward.x, forward.z);
    if (length < 0.01) return;
    const current = useFacades.getState().lowered;
    const next = Object.entries(OUTWARD)
      .filter(([id, [nx, nz]]) => {
        const facing = -(nx * forward.x + nz * forward.z) / length;
        // Hysteresis, so a facade does not flicker while orbiting.
        return facing > (current.includes(id) ? 0.2 : 0.3);
      })
      .map(([id]) => id)
      .join(" ");
    if (next !== current) useFacades.setState({ lowered: next });
  });
  return null;
}

/**
 * Hangs a decoration on the wall right behind it. An item placed over a doorway
 * slides onto the neighbouring wall, and it shrinks down with a cut wall.
 */
export function WallMounted({
  position,
  rotationY = 0,
  halfWidth,
  top,
  bottom = top,
  squash = false,
  children,
}: {
  position: [number, number, number];
  rotationY?: number;
  halfWidth: number;
  top: number;
  bottom?: number;
  /** Only flatten the height (windows keep their width). */
  squash?: boolean;
  children: ReactNode;
}) {
  const heightOf = useWallHeights();
  const [x, y, z] = position;
  const alongX = Math.abs(Math.cos(rotationY)) > 0.5;
  const along = alongX ? x : z;
  const across = alongX ? z : x;

  let wall: WallSeg | null = null;
  let range: [number, number] = [0, 0];
  let best = Infinity;
  for (const segment of WALLS) {
    if (alongX !== (segment.az === segment.bz)) continue;
    if (Math.abs(across - (alongX ? segment.az : segment.ax)) > 0.35) continue;
    const a = alongX ? Math.min(segment.ax, segment.bx) : Math.min(segment.az, segment.bz);
    const b = alongX ? Math.max(segment.ax, segment.bx) : Math.max(segment.az, segment.bz);
    const distance = Math.max(a - along, along - b, 0);
    if (distance < best) {
      best = distance;
      wall = segment;
      range = [a, b];
    }
  }

  let px = along;
  let py = y;
  let scale = 1;
  if (wall) {
    const [a, b] = range;
    scale = Math.min(1, (b - a) / (halfWidth * 2));
    const height = heightOf(wall);
    if (height < y + top * scale) scale = Math.min(scale, (height - 0.1) / (top + bottom));
    if (height < y + top * scale) py = 0.05 + bottom * scale;
    const half = squash ? halfWidth : halfWidth * scale;
    px = half * 2 >= b - a ? (a + b) / 2 : THREE.MathUtils.clamp(along, a + half, b - half);
  }

  return (
    <group
      position={alongX ? [px, py, z] : [x, py, px]}
      rotation={[0, rotationY, 0]}
      scale={squash ? [1, scale, 1] : scale}
    >
      {children}
    </group>
  );
}
