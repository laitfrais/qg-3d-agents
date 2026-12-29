"use client";

import { useEffect } from "react";
import { QgHud } from "./hud/QgHud";
import { SceneLoader } from "./SceneLoader";
import { Toaster } from "./ui/sonner";
import { startRealtime } from "@/lib/realtime";
import { useQgStore } from "@/lib/store";

export function QgApp() {
  const hydrate = useQgStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
    return startRealtime();
  }, [hydrate]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b1220]">
      <SceneLoader />
      <QgHud />
      <Toaster />
    </main>
  );
}
