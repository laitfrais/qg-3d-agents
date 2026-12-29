"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Command,
  Eye,
  FolderOpen,
  Gauge,
  MessageSquare,
  Monitor,
  Users,
} from "lucide-react";
import { ROOM_KEYS, ZONE_LABELS } from "@/lib/building-plan";
import { getContact, getMeeting } from "@/lib/office-sim";
import { AgentAvatar } from "./AgentAvatar";
import { agentDisplayName, isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { DisplayStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Command as CommandRoot,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const AgentDrawer = dynamic(() => import("./AgentDrawer").then((mod) => mod.AgentDrawer), { ssr: false });
const DeskPanel = dynamic(() => import("./DeskPanel").then((mod) => mod.DeskPanel), { ssr: false });
const KpiModal = dynamic(() => import("./KpiModal").then((mod) => mod.KpiModal), { ssr: false });

const ORDER: DisplayStatus[] = ["needs_input", "working", "done", "waiting_work", "on_break", "absent", "error"];

export function QgHud() {
  const agents = useQgStore((state) => state.agents);
  const states = useQgStore((state) => state.states);
  const unread = useQgStore((state) => state.unread);
  const selected = useQgStore((state) => state.selectedAgentId);
  const cameraMode = useQgStore((state) => state.cameraMode);
  const qualityLow = useQgStore((state) => state.qualityLow);
  const demoMode = useQgStore((state) => state.demoMode);
  const loadError = useQgStore((state) => state.loadError);
  const staleHours = useQgStore((state) => state.staleHours);
  const events = useQgStore((state) => state.events);
  const validations = useQgStore((state) => state.validations);
  const openDesk = useQgStore((state) => state.openDesk);
  const leoMessages = useQgStore((state) => state.leoMessages);
  const paletteOpen = useQgStore((state) => state.paletteOpen);
  const actionsOpen = useQgStore((state) => state.actionsOpen);
  const demoOpen = useQgStore((state) => state.demoOpen);
  const bannerTick = useQgStore((state) => state.bannerTick);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const setCameraMode = useQgStore((state) => state.setCameraMode);
  const setQualityLow = useQgStore((state) => state.setQualityLow);
  const setFocusZone = useQgStore((state) => state.setFocusZone);
  const setPaletteOpen = useQgStore((state) => state.setPaletteOpen);
  const setActionsOpen = useQgStore((state) => state.setActionsOpen);
  const setDemoOpen = useQgStore((state) => state.setDemoOpen);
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
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const room = ROOM_KEYS[event.key];
      if (room) {
        useQgStore.getState().selectAgent(null);
        setFocusZone(room === "overview" ? null : room);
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

  const waiting = agents.filter((agent) => {
    const state = states[agent.id];
    if (state?.status !== "needs_input") return false;
    return !leoMessages.some(
      (item) => item.kind === "answer" && item.targetAgentId === agent.id && item.createdAt >= state.observedAt,
    );
  });
  const pendingFiles = validations.filter((item) => item.status === "pending").length;
  const meeting = getMeeting();
  const contact = getContact();
  void bannerTick;

  return (
    <TooltipProvider>
      <div className="pointer-events-none absolute inset-0 z-10 text-[#e8eef8]">
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="pointer-events-none absolute left-3 right-3 top-3 z-20 flex flex-col gap-2"
        >
          <Card className="pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2">
            <div className="mr-2">
              <div className="text-sm font-semibold">QG 3D des agents IA</div>
              <div className="text-[11px] text-[#93a4bd]">
                {demoMode ? "Mode démo local" : loadError ? "Lecture impossible" : "Temps réel"} ·{" "}
                {now ? new Date(now).toLocaleTimeString("fr-FR") : "--:--:--"}
              </div>
            </div>
            <Button
              size="sm"
              className="bg-[#d6b25e] text-[#1a140e] hover:bg-[#e4c57a]"
              onClick={() => {
                setFocusZone("leo");
                openDesk("reply");
              }}
            >
              {waiting.length} agent{waiting.length > 1 ? "s" : ""} attend{waiting.length > 1 ? "ent" : ""} devant ton bureau
            </Button>
            <Button size="sm" className="bg-[#7c3aed] text-white hover:bg-[#6d28d9]" onClick={() => openDesk("validations")}>
              <FolderOpen className="h-3.5 w-3.5" />
              {pendingFiles} dossier{pendingFiles > 1 ? "s" : ""}
            </Button>
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-black/25 px-2 py-1">
              {ORDER.map((status) => (
                <span key={status} className="flex items-center gap-1 px-1 text-[11px]" style={{ color: STATUS_COLOR[status] }} title={STATUS_LABEL[status]}>
                  <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLOR[status] }} />
                  {counts[status]}
                </span>
              ))}
            </div>
            <Button size="sm" variant="secondary" onClick={() => openDesk("grok")}>
              Grok Bot
            </Button>
            <div className="ml-auto flex flex-wrap gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="sm" variant="outline" onClick={() => setCameraMode(cameraMode === "aerial" ? "fpv" : "aerial")}>
                    <Eye className="h-3.5 w-3.5" />
                    {cameraMode === "aerial" ? "Vue aérienne" : "1re personne"}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Changer de caméra</TooltipContent>
              </Tooltip>
              <Button size="sm" variant="outline" onClick={() => setQualityLow(!qualityLow)}>
                <Gauge className="h-3.5 w-3.5" />
                {qualityLow ? "Qualité basse" : "Qualité haute"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPaletteOpen(true)}>
                <Command className="h-3.5 w-3.5" />
                Commandes
              </Button>
              <Button size="sm" variant="outline" onClick={() => setActionsOpen(!actionsOpen)}>
                <Activity className="h-3.5 w-3.5" />
                Actions
              </Button>
              {demoMode ? (
                <Button size="sm" variant="outline" onClick={() => setDemoOpen(!demoOpen)}>
                  <Monitor className="h-3.5 w-3.5" />
                  Démo
                </Button>
              ) : null}
            </div>
          </Card>
          {demoMode ? (
            <Card className="pointer-events-auto border-[#f0b429]/40 px-4 py-2 text-sm text-[#f0b429]">
              Mode démo : aucune clé serveur Supabase. Les statuts affichés sont des exemples locaux, pas l&apos;équipe en production.
            </Card>
          ) : null}
          {loadError ? (
            <Card className="pointer-events-auto border-[#f07178]/40 px-4 py-2 text-sm text-[#f07178]">
              Impossible de lire les statuts. Vérifier la clé serveur, les migrations et l&apos;Edge Function.
            </Card>
          ) : null}
        </motion.div>

        {meeting.active ? (
          <Card className="pointer-events-auto absolute left-1/2 top-24 -translate-x-1/2 border-[#7c3aed]/40 px-4 py-2 text-sm">
            Réunion générale · {meeting.reason} · {Math.max(0, Math.ceil((meeting.endsAt - now) / 1000))} s
          </Card>
        ) : null}
        {contact?.active ? (
          <Card className="pointer-events-auto absolute left-1/2 top-36 -translate-x-1/2 border-[#818cf8]/40 px-4 py-2 text-sm">
            Contact · {contact.summary || "Échange entre agents"} · {Math.max(0, Math.ceil((contact.endsAt - now) / 1000))} s
          </Card>
        ) : null}

        <Card className="pointer-events-auto absolute left-3 top-44 w-72 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
            <MessageSquare className="h-4 w-4 text-[#818cf8]" />
            File d&apos;attente
          </div>
          {waiting.length === 0 ? <p className="text-xs text-[#93a4bd]">Personne n&apos;attend.</p> : null}
          <div className="space-y-1">
            {waiting.map((agent) => (
              <button
                key={agent.id}
                className="block w-full rounded-lg bg-white/6 px-2 py-1.5 text-left text-xs hover:bg-white/10"
                onClick={() => selectAgent(agent.id)}
              >
                <div className="flex items-center gap-2">
                  <AgentAvatar agent={agent} size={28} />
                  <div className="font-medium">{agentDisplayName(agent)}</div>
                </div>
                <div className="mt-1 text-[#f0b429]">{states[agent.id]?.question || states[agent.id]?.summary}</div>
              </button>
            ))}
          </div>
        </Card>

        <Card className="pointer-events-auto absolute bottom-3 left-3 right-3 flex gap-2 overflow-x-auto p-2">
          <Users className="mt-2 h-4 w-4 shrink-0 text-[#93a4bd]" />
          {agents.map((agent) => {
            const live = states[agent.id];
            const status = live ? effectiveLiveStatus(live.status, live.observedAt, now) : "absent";
            const stale = !demoMode && isStale(live?.observedAt, staleHours, now);
            return (
              <button
                key={agent.id}
                onClick={() => selectAgent(agent.id)}
                className={`shrink-0 rounded-lg px-2 py-1 text-left text-xs ${selected === agent.id ? "bg-[#7c3aed]/30" : "bg-white/6"} ${stale ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-1.5">
                  <AgentAvatar agent={agent} size={22} />
                  <span>{agentDisplayName(agent)}</span>
                </div>
                <div style={{ color: STATUS_COLOR[status] }}>
                  {stale ? "Silencieux" : STATUS_LABEL[status]}
                  {unread[agent.id] ? ` · ${unread[agent.id]}` : ""}
                </div>
              </button>
            );
          })}
        </Card>

        {actionsOpen ? (
          <Card className="pointer-events-auto absolute right-3 top-36 w-56 p-2 text-sm">
            {Object.entries(ZONE_LABELS).map(([id, label]) => (
              <button
                key={id}
                className="block w-full rounded px-2 py-1 text-left hover:bg-white/8"
                onClick={() => {
                  setFocusZone(id);
                  setActionsOpen(false);
                }}
              >
                {label}
              </button>
            ))}
          </Card>
        ) : null}

        {demoOpen && demoMode ? <DemoPanel /> : null}

        {!demoMode ? (
          <Card className="pointer-events-auto absolute right-3 top-28 w-64 p-3">
            <div className="mb-2 text-sm font-medium">Fil d&apos;activité</div>
            {events.length === 0 ? <p className="text-xs text-[#93a4bd]">Aucun événement pour le moment.</p> : null}
            <ScrollArea className="h-64">
              <div className="space-y-1 pr-2">
                {events.slice(0, 12).map((event) => {
                  const agent = agents.find((item) => item.id === event.agentId);
                  return (
                    <button
                      key={event.id}
                      className="block w-full rounded-lg bg-white/6 px-2 py-1.5 text-left text-xs"
                      onClick={() => event.agentId && selectAgent(event.agentId)}
                    >
                      <div className="font-medium">{agent ? agentDisplayName(agent) : "QG"}</div>
                      <div className="text-[#93a4bd]">{event.summary || event.kind}</div>
                    </button>
                  );
                })}
              </div>
            </ScrollArea>
          </Card>
        ) : null}

        <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
          <DialogContent className="p-0">
            <DialogTitle className="sr-only">Palette de commandes</DialogTitle>
            <CommandRoot>
              <CommandInput placeholder="Aller à un agent ou une pièce…" />
              <CommandList>
                <CommandEmpty>Aucun résultat.</CommandEmpty>
                <CommandGroup heading="Agents">
                  {agents.map((agent) => (
                    <CommandItem
                      key={agent.id}
                      value={agentDisplayName(agent)}
                      onSelect={() => {
                        selectAgent(agent.id);
                        setPaletteOpen(false);
                      }}
                    >
                      <AgentAvatar agent={agent} size={22} />
                      {agentDisplayName(agent)}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandGroup heading="Pièces">
                  {Object.entries(ZONE_LABELS).map(([id, label]) => (
                    <CommandItem
                      key={id}
                      value={label}
                      onSelect={() => {
                        setFocusZone(id);
                        setPaletteOpen(false);
                      }}
                    >
                      {label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </CommandRoot>
          </DialogContent>
        </Dialog>

        {selected ? <AgentDrawer /> : null}
        <DeskPanel />
        <KpiModal />
        {cameraMode === "fpv" ? (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded-lg border border-white/10 bg-[#0d1424]/70 px-3 py-1 text-xs text-[#93a4bd] backdrop-blur-md">
            ZQSD / WASD pour marcher, clic pour verrouiller le pointeur
          </div>
        ) : null}
      </div>
    </TooltipProvider>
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
    <Card className="pointer-events-auto absolute right-3 top-36 w-72 p-3 text-sm">
      <div className="mb-2 font-medium">Mode démo local</div>
      <p className="mb-2 text-xs text-[#93a4bd]">Aucune écriture réseau. Les changements restent dans cet onglet.</p>
      <select
        value={agentId}
        onChange={(event) => setAgentId(event.target.value)}
        className="mb-2 w-full rounded-lg border border-white/12 bg-black/30 px-2 py-1 text-xs"
      >
        {agents.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {agentDisplayName(agent)}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-1">
        <Button size="sm" variant="secondary" onClick={() => setAgentStatus(agentId, "working")}>
          En cours
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setAgentStatus(agentId, "needs_input")}>
          Attend ta validation
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setAgentStatus(agentId, "done")}>
          Terminé
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setAgentStatus(agentId, "on_break")}>
          En pause
        </Button>
      </div>
      <Button
        size="sm"
        variant="outline"
        className="mt-2 w-full"
        onClick={() => triggerContact(agentId, [agents.find((agent) => agent.id !== agentId)?.id ?? agentId], "Point rapide")}
      >
        Contact 1 destinataire
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="mt-1 w-full"
        onClick={() =>
          triggerContact(
            agentId,
            agents.filter((agent) => agent.id !== agentId).slice(0, 2).map((agent) => agent.id),
            "Point à trois",
          )
        }
      >
        Contact groupe
      </Button>
      <Button size="sm" variant="outline" className="mt-1 w-full" onClick={() => triggerAction(agentId, "send_mail")}>
        Action boîte aux lettres
      </Button>
      <Button size="sm" variant="outline" className="mt-1 w-full" onClick={() => triggerMeeting("Point d'équipe")}>
        Réunion générale
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="mt-1 w-full"
        onClick={() => simulateReply(agentId, "Réponse simulée depuis le mode démo.")}
      >
        Réponse de chat simulée
      </Button>
    </Card>
  );
}
