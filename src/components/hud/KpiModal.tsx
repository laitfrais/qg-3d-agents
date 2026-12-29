"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useQgStore } from "@/lib/store";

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
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-xl rounded-xl border border-[#2a3a55] bg-[#121a2b] p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{screen.title}</h2>
          <button className="text-sm text-[#93a4bd]" onClick={() => selectScreen(null)}>
            Fermer
          </button>
        </div>
        {Object.keys(payload).length === 0 ? (
          <p className="mb-3 text-sm text-[#93a4bd]">Aucune donnée pour cet écran.</p>
        ) : (
          <pre className="qg-scroll mb-3 max-h-40 overflow-auto rounded-lg bg-[#0b1220] p-3 text-xs text-[#c5d2e6]">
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
                <Line type="monotone" dataKey="value" stroke="#5b8cff" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-[#93a4bd]">Détail de l&apos;écran mural.</p>
        )}
      </div>
    </div>
  );
}
