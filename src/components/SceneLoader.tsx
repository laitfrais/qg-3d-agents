"use client";

import dynamic from "next/dynamic";

const SceneCanvas = dynamic(() => import("./scene/SceneCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#0b1220] text-sm text-[#93a4bd]">
      Chargement de la scène 3D…
    </div>
  ),
});

export function SceneLoader() {
  return <SceneCanvas />;
}
