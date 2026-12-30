"use client";

import { Canvas } from "@react-three/fiber";
import { ContactShadows, Environment, PerformanceMonitor, useProgress } from "@react-three/drei";
import { Bloom, EffectComposer, SMAA, SSAO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { tickOffice, initOfficeSim } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { useIsMobile, useIsTouch } from "@/lib/use-mobile";
import { Agents } from "./Agents";
import { Building } from "./Building";
import { CameraRig } from "./Cameras";
import { DayNight } from "./DayNight";
import { TeamMembers } from "./TeamMembers";
import { WallScreens } from "./WallScreens";
import { useFrame } from "@react-three/fiber";
import { FURNITURE_URLS } from "@/lib/character-models";
import { useGLTF } from "@react-three/drei";

FURNITURE_URLS.forEach((url) => useGLTF.preload(url));

function SimulationTicker() {
  useFrame((_, dt) => {
    if (useQgStore.getState().paused) return;
    // Capped, so a hidden tab coming back does not leap; still real speed down to 4 fps.
    tickOffice(Math.min(dt, 0.25));
  });
  return null;
}

/** Phones and touch screens render like the "Léger" mode: no shadows, no effects. */
function useHandheld() {
  const mobile = useIsMobile();
  const touch = useIsTouch();
  return mobile || touch;
}

function SceneEffects() {
  const qualityLow = useQgStore((state) => state.qualityLow);
  const handheld = useHandheld();
  if (qualityLow || handheld) return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass>
      <SSAO intensity={12} radius={0.18} luminanceInfluence={0.4} />
      <Bloom intensity={0.16} luminanceThreshold={1} mipmapBlur />
      {/* The composer turns the renderer's tone mapping off: without this, HDR values clip to white. */}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <SMAA />
    </EffectComposer>
  );
}

export function SceneProgress() {
  const { progress, active } = useProgress();
  if (!active && progress >= 100) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#0b1220]/70 text-sm text-[#e8eef8]">
      Chargement de la scène 3D… {Math.round(progress)} %
    </div>
  );
}

export default function SceneCanvas() {
  const [dpr, setDpr] = useState(1.25);
  const qualityLow = useQgStore((state) => state.qualityLow);
  const hydrate = useQgStore((state) => state.hydrate);
  const handheld = useHandheld();
  const lite = qualityLow || handheld;

  useEffect(() => {
    initOfficeSim();
    hydrate();
  }, [hydrate]);

  return (
    <>
      <Canvas
        shadows={!lite}
        dpr={qualityLow ? 1 : handheld ? Math.min(dpr, 1.25) : dpr}
        camera={{ position: [0.02, 1.62, -3.42], fov: 52, near: 0.05, far: 160 }}
        gl={{ antialias: !qualityLow && (handheld || dpr < 1.5), powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.shadowMap.type = THREE.PCFShadowMap;
          // Low quality (no composer); same curve as the ToneMapping effect.
          gl.toneMapping = THREE.NeutralToneMapping;
        }}
      >
        <PerformanceMonitor
          onIncline={() => setDpr(1.5)}
          onDecline={() => setDpr(1)}
          flipflops={3}
          onFallback={() => setDpr(1)}
        />
        <color attach="background" args={["#1a1410"]} />
        <Environment files="/hdri/studio_small_03_1k.hdr" environmentIntensity={0.2} />
        <DayNight />
        <Building />
        <WallScreens />
        <Agents />
        <TeamMembers />
        {!lite ? <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={32} blur={2.2} far={8} /> : null}
        <CameraRig />
        <SimulationTicker />
        <SceneEffects />
      </Canvas>
      <SceneProgress />
    </>
  );
}
