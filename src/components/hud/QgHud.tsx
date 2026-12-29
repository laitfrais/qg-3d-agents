"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Command,
  Eye,
  MessageSquare,
  Monitor,
  Users,
} from "lucide-react";
import { ZONE_LABELS } from "@/lib/building-plan";
import { getContact, getMeeting } from "@/lib/office-sim";
import { AgentAvatar } from "./AgentAvatar";
import { agentDisplayName, isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { DisplayStatus } from "@/lib/types";

const AgentDrawer = dynamic(() => import("./AgentDrawer").then((mod) => mod.AgentDrawer), { ssr: false });
const KpiModal = dynamic(() => import("./KpiModal").then((mod) => mod.KpiModal), { ssr: false });

const ORDER: DisplayStatus[] = ["needs_input", "working", "done", "waiting_work", "on_break", "absent", "error"];

export function QgHud() {
  const agents = useQgStore((state) => state.agents);
  const states = useQgStore((state) => state.states);
  const unread = useQgStore((state) => state.unread);
  const selected = useQgStore((state) => state.selectedAgentId);
  const cameraMode = useQgStore((state) => state.cameraMode);
  const demoMode = useQgStore((state) => state.demoMode);
  const loadError = useQgStore((state) => state.loadError);
  const staleHours = useQgStore((state) => state.staleHours);
  const events = useQgStore((state) => state.events);
  const validations = useQgStore((state) => state.validations);
  const paletteOpen = useQgStore((state) => state.paletteOpen);
  const actionsOpen = useQgStore((state) => state.actionsOpen);
  const demoOpen = useQgStore((state) => state.demoOpen);
  const bannerTick = useQgStore((state) => state.bannerTick);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const setCameraMode = useQgStore((state) => state.setCameraMode);
  const setFocusZone = useQgStore((state) => state.setFocusZone);
  const setPaletteOpen = useQgStore((state) => state.setPaletteOpen);
  const setActionsOpen = useQgStore((state) => state.setActionsOpen);
  const setDemoOpen = useQgStore((state) => state.setDemoOpen);
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(!useQgStore.getState().paletteOpen);
      }
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setActionsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(timer);
    };
  }, [setActionsOpen, setPaletteOpen]);

  useEffect(() => {
    let current = "";
    const check = async () => {
      try {
        const response = await fetch("/api/version", { cache: "no-store" });
        const data = (await response.json()) as { buildId?: string };
        if (!data.buildId) return;
        if (!current) current = data.buildId;
        else if (current !== data.buildId) window.location.reload();
      } catch {
        // Version checks stay silent when the route is briefly unavailable.
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const counts = useMemo(() => {
    const next: Record<DisplayStatus, number> = {
      needs_input: 0,
      working: 0,
      done: 0,
      waiting_work: 0,
      on_break: 0,
      absent: 0,
      error: 0,
    };
    for (const agent of agents) {
      const state = states[agent.id];
      const status = state ? effectiveLiveStatus(state.status, state.observedAt, now) : "waiting_work";
      const key = (status === "error" ? "error" : status) as DisplayStatus;
      next[key] += 1;
    }
    return next;
  }, [agents, now, states]);

  const waitingIds = new Set(
    validations.length > 0
      ? validations.map((item) => item.agentId)
      : agents.filter((agent) => states[agent.id]?.status === "needs_input").map((agent) => agent.id),
  );
  const waiting = agents.filter((agent) => waitingIds.has(agent.id));
  const meeting = getMeeting();
  const contact = getContact();
  void bannerTick;

  const paletteItems = agents
    .filter((agent) => agentDisplayName(agent).toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="pointer-events-none absolute inset-0 z-10 text-[#e8eef8]">
      <header className="pointer-events-auto absolute left-3 right-3 top-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#2a3a55] bg-[#121a2b] px-3 py-2">
        <div className="mr-2">
          <div className="text-sm font-semibold">QG 3D des agents IA</div>
          <div className="text-[11px] text-[#93a4bd]">
            {demoMode ? "Mode démo local" : loadError ? "Lecture impossible" : "Temps réel"} · {now ? new Date(now).toLocaleTimeString("fr-FR") : "--:--:--"}
          </div>
        </div>
        {ORDER.map((status) => (
          <span
            key={status}
            className="rounded-full border border-[#2a3a55] px-2 py-0.5 text-[11px]"
            style={{ color: STATUS_COLOR[status] }}
          >
            {STATUS_LABEL[status]} {counts[status]}
          </span>
        ))}
        <div className="ml-auto flex gap-2">
          <button
            className="rounded-lg border border-[#2a3a55] px-2 py-1 text-xs"
            onClick={() => setCameraMode(cameraMode === "aerial" ? "fpv" : "aerial")}
          >
            <Eye className="mr-1 inline h-3.5 w-3.5" />
            {cameraMode === "aerial" ? "Vue aérienne" : "1re personne"}
          </button>
          <button className="rounded-lg border border-[#2a3a55] px-2 py-1 text-xs" onClick={() => setPaletteOpen(true)}>
            <Command className="mr-1 inline h-3.5 w-3.5" />
            Commandes
          </button>
          <button className="rounded-lg border border-[#2a3a55] px-2 py-1 text-xs" onClick={() => setActionsOpen(!actionsOpen)}>
            <Activity className="mr-1 inline h-3.5 w-3.5" />
            Actions
          </button>
          {demoMode ? (
            <button className="rounded-lg border border-[#2a3a55] px-2 py-1 text-xs" onClick={() => setDemoOpen(!demoOpen)}>
              <Monitor className="mr-1 inline h-3.5 w-3.5" />
              Démo
            </button>
          ) : null}
        </div>
      </header>

      {demoMode ? (
        <div className="pointer-events-auto absolute left-3 right-3 top-[4.6rem] z-20 rounded-lg border border-[#f0b429] bg-[#121a2b] px-4 py-2 text-sm text-[#f0b429]">
          Mode démo : aucune clé serveur Supabase. Les statuts affichés sont des exemples locaux, pas l&apos;équipe en production.
        </div>
      ) : null}
      {loadError ? (
        <div className="pointer-events-auto absolute left-3 right-3 top-[4.6rem] z-20 rounded-lg border border-[#f07178] bg-[#121a2b] px-4 py-2 text-sm text-[#f07178]">
          Impossible de lire les statuts. Vérifier la clé serveur, les migrations et l&apos;Edge Function.
        </div>
      ) : null}

      {meeting.active ? (
        <div className="pointer-events-auto absolute left-1/2 top-20 -translate-x-1/2 rounded-lg border border-[#5b8cff] bg-[#121a2b] px-4 py-2 text-sm">
          Réunion générale · {meeting.reason} · {Math.max(0, Math.ceil((meeting.endsAt - now) / 1000))} s
        </div>
      ) : null}
      {contact?.active ? (
        <div className="pointer-events-auto absolute left-1/2 top-32 -translate-x-1/2 rounded-lg border border-[#f0b429] bg-[#121a2b] px-4 py-2 text-sm">
          Contact · {contact.summary || "Échange entre agents"} · {Math.max(0, Math.ceil((contact.endsAt - now) / 1000))} s
        </div>
      ) : null}

      <aside className="pointer-events-auto absolute left-3 top-32 w-64 rounded-xl border border-[#2a3a55] bg-[#121a2b] p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <MessageSquare className="h-4 w-4" />
          Attend ta validation
        </div>
        {waiting.length === 0 ? <p className="text-xs text-[#93a4bd]">Personne n&apos;attend.</p> : null}
        <div className="space-y-1">
          {waiting.map((agent) => (
            <button
              key={agent.id}
              className="block w-full rounded-lg bg-[#182338] px-2 py-1.5 text-left text-xs"
              onClick={() => selectAgent(agent.id)}
            >
              <div className="flex items-center gap-2">
                <AgentAvatar agent={agent} size={22} />
                <div className="font-medium">{agentDisplayName(agent)}</div>
              </div>
              <div className="text-[#f0b429]">
                {validations.find((item) => item.agentId === agent.id)?.summary || states[agent.id]?.summary}
              </div>
            </button>
          ))}
        </div>
      </aside>

      <div className="pointer-events-auto absolute bottom-3 left-3 right-3 flex gap-2 overflow-x-auto rounded-xl border border-[#2a3a55] bg-[#121a2b] p-2">
        <Users className="mt-2 h-4 w-4 shrink-0 text-[#93a4bd]" />
        {agents.map((agent) => {
          const live = states[agent.id];
          const status = live ? effectiveLiveStatus(live.status, live.observedAt, now) : "absent";
          const stale = !demoMode && isStale(live?.observedAt, staleHours, now);
          return (
            <button
              key={agent.id}
              onClick={() => selectAgent(agent.id)}
              className={`shrink-0 rounded-lg px-2 py-1 text-left text-xs ${selected === agent.id ? "bg-[#1d3358]" : "bg-[#182338]"} ${stale ? "opacity-50" : ""}`}
            >
              <div className="flex items-center gap-1.5">
                <AgentAvatar agent={agent} size={18} />
                <span>{agentDisplayName(agent)}</span>
              </div>
              <div style={{ color: STATUS_COLOR[status] }}>
                {stale ? "Silencieux" : STATUS_LABEL[status]}
                {unread[agent.id] ? ` · ${unread[agent.id]}` : ""}
              </div>
            </button>
          );
        })}
      </div>

      {actionsOpen ? (
        <div className="pointer-events-auto absolute right-3 top-20 w-56 rounded-xl border border-[#2a3a55] bg-[#121a2b] p-2 text-sm">
          {Object.entries(ZONE_LABELS).map(([id, label]) => (
            <button
              key={id}
              className="block w-full rounded px-2 py-1 text-left hover:bg-[#182338]"
              onClick={() => {
                setFocusZone(id);
                setActionsOpen(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {demoOpen && demoMode ? <DemoPanel /> : null}

      {!demoMode ? (
        <aside className="pointer-events-auto absolute right-3 top-24 w-64 rounded-xl border border-[#2a3a55] bg-[#121a2b] p-3">
          <div className="mb-2 text-sm font-medium">Fil d&apos;activité</div>
          {events.length === 0 ? <p className="text-xs text-[#93a4bd]">Aucun événement pour le moment.</p> : null}
          <div className="qg-scroll max-h-64 space-y-1 overflow-y-auto">
            {events.slice(0, 12).map((event) => {
              const agent = agents.find((item) => item.id === event.agentId);
              return (
                <button
                  key={event.id}
                  className="block w-full rounded-lg bg-[#182338] px-2 py-1.5 text-left text-xs"
                  onClick={() => event.agentId && selectAgent(event.agentId)}
                >
                  <div className="font-medium">{agent ? agentDisplayName(agent) : "QG"}</div>
                  <div className="text-[#93a4bd]">{event.summary || event.kind}</div>
                </button>
              );
            })}
          </div>
        </aside>
      ) : null}

      {paletteOpen ? (
        <div className="pointer-events-auto absolute inset-0 z-40 flex items-start justify-center bg-black/40 pt-36">
          <div className="w-full max-w-lg rounded-xl border border-[#2a3a55] bg-[#121a2b] p-3">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Aller à un agent…"
              className="mb-2 w-full rounded-lg border border-[#2a3a55] bg-[#0b1220] px-3 py-2 text-sm outline-none"
            />
            {paletteItems.map((agent) => (
              <button
                key={agent.id}
                className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-[#182338]"
                onClick={() => {
                  selectAgent(agent.id);
                  setPaletteOpen(false);
                }}
              >
                <span className="flex items-center gap-2">
                  <AgentAvatar agent={agent} size={22} />
                  {agentDisplayName(agent)}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {selected ? <AgentDrawer /> : null}
      <KpiModal />
      {cameraMode === "fpv" ? (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded bg-[#121a2b] px-3 py-1 text-xs text-[#93a4bd]">
          ZQSD / WASD pour marcher, clic pour verrouiller le pointeur
        </div>
      ) : null}
    </div>
  );
}

function DemoPanel() {
  const agents = useQgStore((state) => state.agents);
  const setAgentStatus = useQgStore((state) => state.setAgentStatus);
  const triggerContact = useQgStore((state) => state.triggerContact);
  const triggerAction = useQgStore((state) => state.triggerAction);
  const triggerMeeting = useQgStore((state) => state.triggerMeeting);
  const simulateReply = useQgStore((state) => state.simulateReply);
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");

  return (
    <div className="pointer-events-auto absolute right-3 top-20 w-72 rounded-xl border border-[#2a3a55] bg-[#121a2b] p-3 text-sm">
      <div className="mb-2 font-medium">Mode démo local</div>
      <p className="mb-2 text-xs text-[#93a4bd]">Aucune écriture réseau. Les changements restent dans cet onglet.</p>
      <select
        value={agentId}
        onChange={(event) => setAgentId(event.target.value)}
        className="mb-2 w-full rounded border border-[#2a3a55] bg-[#0b1220] px-2 py-1 text-xs"
      >
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agentDisplayName(agent)}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-1">
        <button className="rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => setAgentStatus(agentId, "working")}>
          En cours
        </button>
        <button className="rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => setAgentStatus(agentId, "needs_input")}>
          Attend ta validation
        </button>
        <button className="rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => setAgentStatus(agentId, "done")}>
          Terminé
        </button>
        <button className="rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => setAgentStatus(agentId, "on_break")}>
          En pause
        </button>
      </div>
      <button
        className="mt-2 w-full rounded bg-[#182338] px-2 py-1 text-xs"
        onClick={() => triggerContact(agentId, [agents.find((agent) => agent.id !== agentId)?.id ?? agentId], "Point rapide")}
      >
        Contact 1 destinataire
      </button>
      <button
        className="mt-1 w-full rounded bg-[#182338] px-2 py-1 text-xs"
        onClick={() =>
          triggerContact(
            agentId,
            agents.filter((agent) => agent.id !== agentId).slice(0, 2).map((agent) => agent.id),
            "Point à trois",
          )
        }
      >
        Contact groupe
      </button>
      <button className="mt-1 w-full rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => triggerAction(agentId, "send_mail")}>
        Action boîte aux lettres
      </button>
      <button className="mt-1 w-full rounded bg-[#182338] px-2 py-1 text-xs" onClick={() => triggerMeeting("Point d'équipe")}>
        Réunion générale
      </button>
      <button
        className="mt-1 w-full rounded bg-[#182338] px-2 py-1 text-xs"
        onClick={() => simulateReply(agentId, "Réponse simulée depuis le mode démo.")}
      >
        Réponse de chat simulée
      </button>
    </div>
  );
}
