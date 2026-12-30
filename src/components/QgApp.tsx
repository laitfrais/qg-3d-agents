"use client";

import { useEffect } from "react";
import { QgHud } from "./hud/QgHud";
import { SceneLoader } from "./SceneLoader";
import { Toaster } from "./ui/sonner";
import { startRealtime } from "@/lib/realtime";
import { useQgStore } from "@/lib/store";

export function QgApp({ financesUrl }: { financesUrl: string | null }) {
  const hydrate = useQgStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
    return startRealtime();
  }, [hydrate]);

  return (
    <main className="relative h-dvh w-screen overflow-hidden overscroll-none bg-[#0b1220]">
      {/* On phones the 3D tags stay under the HUD and its sheets. */}
      <div className="h-full w-full mobile:relative mobile:isolate touch:touch-none touch:select-none touch:[-webkit-touch-callout:none]">
        <SceneLoader />
      </div>
      <QgHud financesUrl={financesUrl} />
      <Toaster />
    </main>
  );
}
