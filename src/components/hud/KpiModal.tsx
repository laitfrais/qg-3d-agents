"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useQgStore } from "@/lib/store";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export function KpiModal() {
  const screenId = useQgStore((state) => state.selectedScreenId);
  const screen = useQgStore((state) => state.screens.find((item) => item.id === screenId));
  const liveData = useQgStore((state) => state.liveData);
  const history = useQgStore((state) => state.metricHistory);
  const selectScreen = useQgStore((state) => state.selectScreen);

  if (!screen) return null;
  const payload = liveData[screen.liveKey] ?? {};
  const points = (history[screen.liveKey] ?? []).map((point) => ({
    t: new Date(point.t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    value: point.value,
  }));

  return (
    <Dialog open onOpenChange={(open) => !open && selectScreen(null)}>
      <DialogContent>
        <DialogTitle>{screen.title}</DialogTitle>
        {Object.keys(payload).length === 0 ? (
          <p className="mb-3 mt-3 text-sm text-[#93a4bd]">Aucune donnée pour cet écran.</p>
        ) : (
          <pre className="qg-scroll mb-3 mt-3 max-h-40 overflow-auto rounded-lg bg-black/30 p-3 text-xs text-[#c5d2e6]">
            {JSON.stringify(payload, null, 2)}
          </pre>
        )}
        {screen.kind === "kpi" ? (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points}>
                <XAxis dataKey="t" stroke="#93a4bd" fontSize={11} />
                <YAxis stroke="#93a4bd" fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="value" stroke="#7c3aed" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-[#93a4bd]">Détail de l&apos;écran mural.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
