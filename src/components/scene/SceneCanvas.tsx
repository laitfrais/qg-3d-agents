"use client";

import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { tickOffice, initOfficeSim } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { Agents } from "./Agents";
import { Building } from "./Building";
import { CameraRig } from "./Cameras";
import { DayNight } from "./DayNight";
import { WallScreens } from "./WallScreens";
import { useFrame } from "@react-three/fiber";

function SimulationTicker() {
  useFrame((_, dt) => {
    tickOffice(Math.min(dt, 0.05));
  });
  return null;
}

export default function SceneCanvas() {
  const [dpr, setDpr] = useState(1.25);
  const hydrate = useQgStore((state) => state.hydrate);

  useEffect(() => {
    initOfficeSim();
    hydrate();
  }, [hydrate]);

  return (
    <Canvas
      shadows
      dpr={dpr}
      camera={{ position: [0, 24, 30], fov: 45, near: 0.1, far: 160 }}
      gl={{ antialias: dpr < 1.5, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.shadowMap.type = THREE.PCFShadowMap;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
      }}
    >
      <PerformanceMonitor
        onIncline={() => setDpr(1.5)}
        onDecline={() => setDpr(1)}
        flipflops={3}
        onFallback={() => setDpr(1)}
      />
      <color attach="background" args={["#87b7e6"]} />
      <DayNight />
      <Building />
      <WallScreens />
      <Agents />
      <CameraRig />
      <SimulationTicker />
    </Canvas>
  );
}
