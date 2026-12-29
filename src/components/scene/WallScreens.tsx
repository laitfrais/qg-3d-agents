"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { contentSignature, drawScreen } from "@/lib/screen-draw";
import { useQgStore } from "@/lib/store";
import { WallMounted } from "./wall-view";

type ScreenRuntime = {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  signature: string;
};

const queue: string[] = [];
const runtimes = new Map<string, ScreenRuntime>();

function ensureRuntime(id: string): ScreenRuntime {
  const existing = runtimes.get(id);
  if (existing) return existing;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const runtime = { canvas, texture, signature: "" };
  runtimes.set(id, runtime);
  return runtime;
}

export function WallScreens() {
  const screens = useQgStore((state) => state.screens);
  const liveData = useQgStore((state) => state.liveData);
  const selectScreen = useQgStore((state) => state.selectScreen);

  const prepared = useMemo(
    () =>
      screens.map((screen) => ({
        screen,
        runtime: typeof document === "undefined" ? null : ensureRuntime(screen.id),
      })),
    [screens],
  );

  useFrame(() => {
    for (const screen of screens) {
      const runtime = ensureRuntime(screen.id);
      const payload = liveData[screen.liveKey];
      const signature = contentSignature(screen.kind, payload);
      if (signature !== runtime.signature && !queue.includes(screen.id)) {
        queue.push(screen.id);
      }
    }
    const nextId = queue.shift();
    if (!nextId) return;
    const screen = screens.find((item) => item.id === nextId);
    if (!screen) return;
    const runtime = ensureRuntime(screen.id);
    const payload = liveData[screen.liveKey];
    drawScreen(runtime.canvas, screen.kind, screen.title, payload);
    runtime.signature = contentSignature(screen.kind, payload);
    runtime.texture.needsUpdate = true;
  });

  return (
    <group>
      {prepared.map(({ screen, runtime }) => (
        <WallMounted
          key={screen.id}
          position={[screen.x, screen.y, screen.z]}
          rotationY={screen.rotY}
          halfWidth={screen.width / 2}
          top={screen.height / 2}
        >
          <mesh
            onClick={(event) => {
              event.stopPropagation();
              selectScreen(screen.id);
            }}
          >
            <planeGeometry args={[screen.width, screen.height]} />
            <meshBasicMaterial map={runtime?.texture ?? null} color={runtime ? "#ffffff" : "#1b2a44"} />
          </mesh>
        </WallMounted>
      ))}
    </group>
  );
}
