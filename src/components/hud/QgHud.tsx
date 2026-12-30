"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Bot,
  Crosshair,
  FlaskConical,
  FolderCheck,
  Gauge,
  MessageCircle,
  Pause,
  Play,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import { ZONE_LABELS } from "@/lib/building-plan";
import type { CameraMode } from "@/lib/store";
import { getContact, getMeeting } from "@/lib/office-sim";
import { AgentAvatar } from "./AgentAvatar";
import { MenuItem, MobileNav, MobileSheet, MobileTopBar } from "./MobileHud";
import { Joystick } from "./Joystick";
import { InboxBoard, useInboxCards } from "./InboxBoard";
import { TeamList, TeamPanel } from "./TeamPanel";
import { agentDisplayName, isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import { useIsMobile, useIsTouch } from "@/lib/use-mobile";
import { useVisualViewport } from "@/lib/use-visual-viewport";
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
import { TooltipProvider } from "@/components/ui/tooltip";

const AgentDrawer = dynamic(() => import("./AgentDrawer").then((mod) => mod.AgentDrawer), { ssr: false });
const DeskPanel = dynamic(() => import("./DeskPanel").then((mod) => mod.DeskPanel), { ssr: false });
const KpiModal = dynamic(() => import("./KpiModal").then((mod) => mod.KpiModal), { ssr: false });
const VoiceHud = dynamic(() => import("./VoiceHud").then((mod) => mod.VoiceHud), { ssr: false });
const VoiceReplies = dynamic(() => import("./VoiceHud").then((mod) => mod.VoiceReplies), { ssr: false });

type TeamTab = "agents" | "recube";

const PRESETS: Array<{ id: CameraMode; key: string; label: string }> = [
  { id: "desk", key: "1", label: "Bureau" },
  { id: "openspace", key: "2", label: "Open-space" },
  { id: "fpv", key: "3", label: "Balade" },
  { id: "command", key: "Tab", label: "Centre de commande" },
];

export function QgHud({ financesUrl }: { financesUrl: string | null }) {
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
  const voiceEvents = useQgStore((state) => state.voiceEvents);
  const walkNearbyId = useQgStore((state) => state.walkNearbyId);
  const paletteOpen = useQgStore((state) => state.paletteOpen);
  const demoOpen = useQgStore((state) => state.demoOpen);
  const bannerTick = useQgStore((state) => state.bannerTick);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const setCameraMode = useQgStore((state) => state.setCameraMode);
  const setQualityLow = useQgStore((state) => state.setQualityLow);
  const setFocusZone = useQgStore((state) => state.setFocusZone);
  const setPaletteOpen = useQgStore((state) => state.setPaletteOpen);
  const setActionsOpen = useQgStore((state) => state.setActionsOpen);
  const setDemoOpen = useQgStore((state) => state.setDemoOpen);
  const paused = useQgStore((state) => state.paused);
  const setPaused = useQgStore((state) => state.setPaused);
  const [now, setNow] = useState(0);
  const [fps, setFps] = useState(0);
  const [teamOpen, setTeamOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  const [teamTab, setTeamTab] = useState<TeamTab>("agents");
  const teamMembers = useQgStore((state) => state.teamMembers);
  const headcount = new Set(teamMembers.map((member) => member.handle)).size;
  const someoneAbsent = teamMembers.some((member) => member.absent);
  const inboxOpen = useQgStore((state) => state.inboxOpen);
  const setInboxOpen = useQgStore((state) => state.setInboxOpen);
  const inbox = useInboxCards();
  const mobile = useIsMobile();
  useVisualViewport();
  const touch = useIsTouch();
  const [menuOpen, setMenuOpen] = useState(false);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const selectScreen = useQgStore((state) => state.selectScreen);
  // Always in front of Léo at the desk; side panels on the right take its place.
  const atDesk = cameraMode === "desk";
  // On a phone the board would hide the whole scene: it only opens on demand.
  const boardShown = (mobile ? inboxOpen : atDesk || inboxOpen) && !selected && !teamOpen && !crewOpen && !activityOpen && !(demoOpen && demoMode);

  const deskPanel = useQgStore((state) => state.deskPanel);
  const sheetOpen =
    boardShown || menuOpen || waitingOpen || teamOpen || crewOpen || activityOpen || (demoOpen && demoMode) || Boolean(selected) || deskPanel !== null;

  /** A phone shows one sheet at a time. */
  function closeSheets() {
    setMenuOpen(false);
    setWaitingOpen(false);
    setTeamOpen(false);
    setCrewOpen(false);
    setActivityOpen(false);
    setDemoOpen(false);
    setInboxOpen(false);
    openDesk(null);
    selectScreen(null);
    selectAgent(null);
  }

  function goTo(mode: CameraMode) {
    selectAgent(null);
    setCameraMode(mode);
    setFocusZone(mode === "desk" ? "leo" : null);
  }

  /** The phone's single "Équipe" entry holds two lists: the AI agents and the Recube people. */
  function openTeam(tab: TeamTab) {
    closeSheets();
    setTeamTab(tab);
    if (tab === "agents") setTeamOpen(true);
    else setCrewOpen(true);
  }

  function chooseAgent(id: string) {
    if (mobile) closeSheets();
    selectAgent(id);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(!useQgStore.getState().paletteOpen);
      }
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setActionsOpen(false);
        if (useQgStore.getState().cameraMode === "fpv") {
          useQgStore.getState().selectAgent(null);
          setCameraMode("desk");
          setFocusZone("leo");
        }
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (event.key === "Tab") {
        event.preventDefault();
        useQgStore.getState().selectAgent(null);
        setCameraMode("command");
        setFocusZone(null);
        return;
      }
      if (event.key.toLowerCase() === "e" && useQgStore.getState().cameraMode === "fpv") {
        const nearby = useQgStore.getState().walkNearbyId;
        if (nearby) {
          event.preventDefault();
          useQgStore.getState().selectAgent(nearby);
        }
        return;
      }
      const preset = PRESETS.find((item) => item.key === event.key);
      if (preset) {
        useQgStore.getState().selectAgent(null);
        setCameraMode(preset.id);
        setFocusZone(preset.id === "desk" ? "leo" : null);
      }
    };
    window.addEventListener("keydown", onKey);
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const loop = (stamp: number) => {
      frames += 1;
      if (stamp - last >= 1000) {
        setFps(frames);
        frames = 0;
        last = stamp;
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(timer);
      window.cancelAnimationFrame(raf);
    };
  }, [setActionsOpen, setCameraMode, setFocusZone, setPaletteOpen]);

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

  const statusLabel = demoMode ? "Démo" : loadError ? "Hors ligne" : "En direct";

  const waitingList = waiting.map((agent) => (
    <button key={agent.id} className="block w-full rounded-xl px-2 py-1.5 text-left text-xs hover:bg-black/5 mobile:min-h-11" onClick={() => chooseAgent(agent.id)}>
      <div className="flex items-center gap-2 font-medium">
        <AgentAvatar agent={agent} size={22} />
        {agentDisplayName(agent)}
      </div>
      <div className="mt-0.5 text-[#9a6700]">{states[agent.id]?.question || states[agent.id]?.summary}</div>
    </button>
  ));

  const teamList = (
    <>
            {agents.map((agent) => {
              const live = states[agent.id];
              const status = live ? effectiveLiveStatus(live.status, live.observedAt, now) : "absent";
              const stale = !demoMode && isStale(live?.observedAt, staleHours, now);
              return (
                <button key={agent.id} onClick={() => chooseAgent(agent.id)} className={`mb-1 block w-full rounded-xl px-2 py-1.5 text-left text-xs mobile:min-h-11 ${selected === agent.id ? "bg-black/10" : "hover:bg-black/5"}`}>
                  <div className="flex items-center gap-2">
                    <AgentAvatar agent={agent} size={22} />
                    <span>{agentDisplayName(agent)}</span>
                  </div>
                  <div style={{ color: STATUS_COLOR[status] }}>{stale ? "Silencieux" : STATUS_LABEL[status]}{unread[agent.id] ? ` · ${unread[agent.id]}` : ""}</div>
                </button>
              );
            })}
            <div className="mt-1 border-t border-black/10 pt-1">
              {Object.entries(ZONE_LABELS).map(([id, label]) => (
                <button
                  key={id}
                  className="block w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-black/5 mobile:min-h-11"
                  onClick={() => {
                    if (mobile) closeSheets();
                    setCameraMode("openspace");
                    setFocusZone(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
    </>
  );

  const activityEmpty =
    events.length === 0 && voiceEvents.length === 0 ? <p className="text-xs text-[#6b5b4b]">Aucun événement pour le moment.</p> : null;

  const activityList = (
              <div className="space-y-1 pr-2">
                {[...voiceEvents, ...events].slice(0, 12).map((event) => {
                  const agent = agents.find((item) => item.id === event.agentId);
                  return (
                    <button key={event.id} className="block w-full rounded-lg px-2 py-1.5 text-left text-xs hover:bg-black/5 mobile:min-h-11" onClick={() => event.agentId && chooseAgent(event.agentId)}>
                      <div className="font-medium">{agent ? agentDisplayName(agent) : "QG"}</div>
                      <div className="text-[#6b5b4b]">{event.summary || event.kind}{event.kind === "voice" ? ` · ${event.status}` : ""}</div>
                    </button>
                  );
                })}
              </div>
  );

  return (
    <TooltipProvider>
      <div className="pointer-events-none absolute inset-0 z-10 text-[#e8eef8]">
        {mobile ? (
          <MobileTopBar
            status={statusLabel}
            online={!demoMode && !loadError}
            inboxCount={inbox.cards.length}
            inboxActive={boardShown}
            decideCount={waiting.length}
            menuOpen={menuOpen}
            onInbox={() => {
              const open = !boardShown;
              closeSheets();
              setInboxOpen(open);
            }}
            onDecide={() => {
              closeSheets();
              openDesk("reply");
            }}
            onMenu={() => {
              const open = !menuOpen;
              closeSheets();
              setMenuOpen(open);
            }}
          />
        ) : (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="pointer-events-none absolute left-2 right-2 top-2 z-20 flex items-start justify-between gap-1"
        >
          <div className="pointer-events-auto flex flex-wrap items-center gap-1">
            <div className="flex items-center gap-2 rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-[#2a2118] shadow-sm backdrop-blur-md">
              <span className="text-sm font-semibold">QG 3D</span>
              <span className={`h-2 w-2 rounded-full ${demoMode || loadError ? "bg-[#d97706]" : "bg-[#16a34a]"}`} />
              <span className="text-[11px]">{statusLabel}</span>
            </div>
            <button
              className={`rounded-full border px-3 py-1.5 text-xs shadow-sm backdrop-blur-md ${inbox.cards.length > 0 ? "border-[#b45309] bg-[#fde68a] font-semibold text-[#5c2d0c]" : "border-white/40 bg-[#f6f1e7]/88 text-[#2a2118]"}`}
              onClick={() => {
                selectAgent(null);
                setTeamOpen(false);
                setCrewOpen(false);
                setActivityOpen(false);
                setDemoOpen(false);
                if (!atDesk) setInboxOpen(!boardShown);
              }}
            >
              Attendent ta réponse · {inbox.cards.length}
            </button>
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/88 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => openDesk("reply")}>
              À décider · {waiting.length}
            </button>
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/88 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => openDesk("validations")}>
              Dossiers · {pendingFiles}
            </button>
            {/* The two read-only pills give way first, so the bar stays on one row. */}
            <span className="rounded-full border border-white/40 bg-[#f6f1e7]/88 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md max-[1499px]:hidden">
              En cours · {counts.working}
            </span>
            <span className="rounded-full border border-white/40 bg-[#f6f1e7]/88 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md max-[1499px]:hidden">
              {agents.length - counts.absent}/{agents.length} agents
            </span>
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/88 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => openDesk("grok")}>
              Grok Bot
            </button>
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1">
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => { setCrewOpen(false); setTeamOpen((open) => !open); }}>
              <Bot className="mr-1 inline h-3.5 w-3.5" />
              Agents
            </button>
            <button
              aria-expanded={crewOpen}
              aria-label={`Équipe, ${headcount} personnes${someoneAbsent ? ", au moins une absence" : ""}`}
              className="relative rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md"
              onClick={() => {
                selectAgent(null);
                setTeamOpen(false);
                setActivityOpen(false);
                setDemoOpen(false);
                setCrewOpen((open) => !open);
              }}
            >
              <Users className="mr-1 inline h-3.5 w-3.5" />
              Équipe
              <span className="ml-1 rounded-full bg-[#2a2118] px-1.5 text-[10px] text-[#f6f1e7]">{headcount}</span>
              {someoneAbsent ? <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#dc2626]" /> : null}
            </button>
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => { setCrewOpen(false); setActivityOpen((open) => !open); }}>
              <Activity className="mr-1 inline h-3.5 w-3.5" />
              Activité
            </button>
            <button
              className="rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md"
              onClick={() => {
                selectAgent(null);
                setCameraMode("desk");
                setFocusZone("leo");
              }}
            >
              Recentrer
            </button>
            <button className="rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => setPaused(!paused)}>
              {paused ? <Play className="mr-1 inline h-3.5 w-3.5" /> : <Pause className="mr-1 inline h-3.5 w-3.5" />}
              {paused ? "Reprendre" : "Pause"}
            </button>
            <button className="rounded-full border border-white/40 bg-[#2a2118]/80 px-3 py-1.5 text-xs text-[#f6f1e7] shadow-sm backdrop-blur-md" onClick={() => setQualityLow(!qualityLow)}>
              {fps || "--"} fps · {qualityLow ? "Léger" : touch ? "Mobile" : "Normal"}
            </button>
            {demoMode ? (
              <button className="rounded-full border border-white/40 bg-[#f6f1e7]/90 px-3 py-1.5 text-xs text-[#2a2118] shadow-sm backdrop-blur-md" onClick={() => setDemoOpen(!demoOpen)}>
                Démo
              </button>
            ) : null}
          </div>
        </motion.div>
        )}
        {/* Desktop: every banner keeps its own spot. Phone: they stack under the top bar. */}
        <div className={`contents mobile:pointer-events-none mobile:absolute mobile:inset-x-2 mobile:top-[var(--qg-top)] mobile:z-20 mobile:flex mobile:flex-col mobile:items-start mobile:gap-1.5 ${sheetOpen ? "mobile:invisible" : ""}`}>
        {demoMode ? (
          <div className="pointer-events-none absolute left-3 top-16 rounded-full bg-[#2a2118]/70 px-3 py-1 text-[11px] text-[#f6e7c1] backdrop-blur-md mobile:static">
            Mode démo · exemples locaux
          </div>
        ) : null}
        {loadError ? (
          <div className="pointer-events-none absolute left-3 top-16 rounded-full bg-[#7f1d1d]/80 px-3 py-1 text-[11px] text-white mobile:static">
            Lecture des statuts impossible
          </div>
        ) : null}

        {meeting.active ? (
          <Card className="pointer-events-auto absolute left-1/2 top-24 -translate-x-1/2 border-[#7c3aed]/40 px-4 py-2 text-sm mobile:static mobile:w-full mobile:translate-x-0">
            Réunion générale · {meeting.reason} · {Math.max(0, Math.ceil((meeting.endsAt - now) / 1000))} s
          </Card>
        ) : null}
        {contact?.active ? (
          <Card className="pointer-events-auto absolute left-1/2 top-36 -translate-x-1/2 border-[#818cf8]/40 px-4 py-2 text-sm mobile:static mobile:w-full mobile:translate-x-0">
            Contact · {contact.summary || "Échange entre agents"} · {Math.max(0, Math.ceil((contact.endsAt - now) / 1000))} s
          </Card>
        ) : null}

        {mobile && waiting.length > 0 ? (
          <button
            type="button"
            data-label-avoid
            className="pointer-events-auto flex min-h-11 items-center gap-2 rounded-full border border-white/40 bg-[#f6f1e7]/92 py-1 pl-1.5 pr-3 text-[#2a2118] shadow-sm backdrop-blur-md"
            onClick={() => {
              closeSheets();
              setWaitingOpen(true);
            }}
          >
            <span className="flex -space-x-2">
              {waiting.slice(0, 3).map((agent) => (
                <AgentAvatar key={agent.id} agent={agent} size={28} />
              ))}
            </span>
            <span className="text-xs font-medium">
              {waiting.length > 1 ? `${waiting.length} agents attendent` : `${agentDisplayName(waiting[0])} attend`} ›
            </span>
          </button>
        ) : null}
        </div>

        {!mobile && waiting.length > 0 ? (
          <div data-label-avoid className="pointer-events-auto absolute left-3 top-16 w-64 rounded-2xl border border-white/30 bg-[#f6f1e7]/88 p-2 text-[#2a2118] shadow-sm backdrop-blur-md">
            {waitingList}
          </div>
        ) : null}

        {mobile && waitingOpen && waiting.length > 0 ? (
          <MobileSheet title="Agents qui attendent" onClose={() => setWaitingOpen(false)}>
            {waitingList}
          </MobileSheet>
        ) : null}

        {(teamOpen || (crewOpen && !selected)) && mobile ? (
          <MobileSheet
            title="Équipe"
            onClose={() => {
              setTeamOpen(false);
              setCrewOpen(false);
            }}
          >
            <div role="group" aria-label="Choisir la liste" className="sticky top-0 z-10 mb-2 flex gap-1 bg-[#f6f1e7] pb-1">
              {([["agents", `Agents IA · ${agents.length}`], ["recube", `Recube · ${headcount}`]] as const).map(([tab, label]) => {
                const active = tab === "agents" ? teamOpen : !teamOpen;
                return (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={active}
                    className={`min-h-11 flex-1 rounded-full border border-black/10 px-3 text-sm font-medium ${active ? "bg-[#2a2118] text-[#f6f1e7]" : "bg-[#fbf8f1]"}`}
                    onClick={() => openTeam(tab)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {teamOpen ? teamList : <TeamList onPick={closeSheets} />}
          </MobileSheet>
        ) : null}
        {teamOpen && !mobile ? (
          <div className="pointer-events-auto absolute right-3 top-16 max-h-[60vh] w-64 overflow-y-auto rounded-2xl border border-white/30 bg-[#f6f1e7]/92 p-2 text-[#2a2118] shadow-sm backdrop-blur-md">
            {teamList}
          </div>
        ) : null}

        {activityOpen && mobile ? (
          <MobileSheet title="Activité" onClose={() => setActivityOpen(false)}>
            {activityEmpty}
            {activityList}
          </MobileSheet>
        ) : null}
        {activityOpen && !mobile ? (
          <div className="pointer-events-auto absolute right-3 top-16 w-72 rounded-2xl border border-white/30 bg-[#f6f1e7]/92 p-3 text-[#2a2118] shadow-sm backdrop-blur-md">
            <div className="mb-2 text-sm font-medium">Activité</div>
            {activityEmpty}
            <ScrollArea className="h-56">
              {activityList}
            </ScrollArea>
          </div>
        ) : null}

        {crewOpen && !selected && !mobile ? <TeamPanel onClose={() => setCrewOpen(false)} /> : null}

        {boardShown ? <InboxBoard onClose={atDesk && !mobile ? undefined : () => setInboxOpen(false)} /> : null}

        {demoOpen && demoMode && !mobile ? <DemoPanel /> : null}
        {demoOpen && demoMode && mobile ? (
          <MobileSheet title="Mode démo local" dark onClose={() => setDemoOpen(false)}>
            <DemoPanel embedded />
          </MobileSheet>
        ) : null}

        {menuOpen && mobile ? (
          <MobileSheet title="Menu" onClose={() => setMenuOpen(false)}>
            <p className="mb-2 px-1 text-xs text-[#6b5b4b]">
              {statusLabel} · En cours {counts.working} · {agents.length - counts.absent}/{agents.length} agents
            </p>
            <div className="grid grid-cols-2 gap-2 landscape:grid-cols-3">
              {financesUrl ? (
                <a href={financesUrl} target="_blank" rel="noopener noreferrer" className="col-span-full flex min-h-12 items-center gap-2 rounded-xl border border-black/10 bg-[#fbf8f1] px-3" onClick={() => setMenuOpen(false)}>
                  <Wallet className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="text-sm">Mes finances</span>
                </a>
              ) : null}
              <MenuItem icon={FolderCheck} label={`Dossiers · ${pendingFiles}`} onClick={() => { closeSheets(); openDesk("validations"); }} />
              <MenuItem icon={MessageCircle} label="Grok Bot" onClick={() => { closeSheets(); openDesk("grok"); }} />
              <MenuItem icon={Bot} label="Agents IA" onClick={() => openTeam("agents")} />
              <MenuItem icon={Users} label="Équipe Recube" onClick={() => openTeam("recube")} />
              <MenuItem icon={Activity} label="Activité" onClick={() => { closeSheets(); setActivityOpen(true); }} />
              <MenuItem icon={Crosshair} label="Recentrer" onClick={() => { closeSheets(); goTo("desk"); }} />
              <MenuItem icon={paused ? Play : Pause} label={paused ? "Reprendre" : "Pause"} onClick={() => setPaused(!paused)} />
              <MenuItem icon={Gauge} label={`${qualityLow ? "Léger" : "Mobile"} · ${fps || "--"} fps`} onClick={() => setQualityLow(!qualityLow)} />
              {demoMode ? <MenuItem icon={FlaskConical} label="Démo" onClick={() => { closeSheets(); setDemoOpen(true); }} /> : null}
              <MenuItem icon={Search} label="Palette de commandes" onClick={() => { closeSheets(); setPaletteOpen(true); }} />
            </div>
          </MobileSheet>
        ) : null}

        {mobile ? (
          <MobileNav
            mode={cameraMode}
            teamOpen={teamOpen || crewOpen}
            teamAlert={someoneAbsent}
            onMode={(mode) => {
              closeSheets();
              goTo(mode);
            }}
            onTeam={() => {
              if (teamOpen || crewOpen) closeSheets();
              else openTeam(teamTab);
            }}
          />
        ) : (
          <div data-label-avoid className="pointer-events-auto absolute bottom-3 left-1/2 flex w-max -translate-x-1/2 items-center gap-1 rounded-full border border-white/40 bg-[#f6f1e7]/92 p-1 text-[#2a2118] shadow-sm backdrop-blur-md">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                className={`rounded-full px-3 py-1.5 text-xs touch:min-h-11 ${cameraMode === preset.id ? "bg-[#2a2118] text-[#f6f1e7]" : "hover:bg-black/5"}`}
                onClick={() => goTo(preset.id)}
              >
                {touch ? preset.label : `${preset.key} ${preset.label}`}
              </button>
            ))}
            {financesUrl ? (
              <>
                <span aria-hidden className="mx-1 h-5 w-px bg-black/15" />
                {/* Base size: the preset buttons inherit it (globals.css overrides their text-xs). */}
                <a href={financesUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 hover:bg-black/5 touch:min-h-11">
                  <Wallet className="h-4 w-4" aria-hidden />
                  Mes finances
                </a>
              </>
            ) : null}
          </div>
        )}

        <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
          <DialogContent className="p-0 mobile:bottom-auto mobile:top-[var(--qg-top)] mobile:rounded-3xl mobile:pt-2">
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
        {cameraMode === "fpv" && touch && !sheetOpen ? <Joystick /> : null}
        {/* With a conversation open on desktop, the talk control moves left only as far as the panel requires. */}
        <div
          className={
            selected
              ? "contents desk:absolute desk:inset-y-0 desk:left-0 desk:block desk:w-[clamp(100%-var(--qg-chat-w)-12px,2*(100%-var(--qg-chat-w)-244px),100%)] desk:[&>div]:max-w-[calc(100%-1rem)]"
              : "contents"
          }
        >
          <VoiceHud />
        </div>
        <VoiceReplies />
        {cameraMode === "fpv" && !touch ? (
          <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 rounded-lg border border-white/30 bg-[#f6f1e7]/90 px-3 py-1 text-xs text-[#2a2118] backdrop-blur-md mobile:bottom-[calc(var(--qg-nav)+64px)] mobile:w-max mobile:max-w-[calc(100%-1rem)]">
            {walkNearbyId
              ? `${agents.find((agent) => agent.id === walkNearbyId)?.name ?? "Agent"} · E ou clic pour parler`
              : "Flèches ou ZQSD / WASD · Maj pour courir · glisser pour regarder · Échap pour le bureau"}
          </div>
        ) : null}
      </div>
    </TooltipProvider>
  );
}

function DemoPanel({ embedded = false }: { embedded?: boolean }) {
  const agents = useQgStore((state) => state.agents);
  const setAgentStatus = useQgStore((state) => state.setAgentStatus);
  const triggerContact = useQgStore((state) => state.triggerContact);
  const triggerAction = useQgStore((state) => state.triggerAction);
  const triggerMeeting = useQgStore((state) => state.triggerMeeting);
  const simulateReply = useQgStore((state) => state.simulateReply);
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");

  return (
    <Card
      className={
        embedded ? "border-0 bg-transparent p-1 text-sm shadow-none" : "pointer-events-auto absolute right-3 top-36 w-72 p-3 text-sm"
      }
    >
      {embedded ? null : <div className="mb-2 font-medium">Mode démo local</div>}
      <p className="mb-2 text-xs text-[#93a4bd]">Aucune écriture réseau. Les changements restent dans cet onglet.</p>
      <select
        value={agentId}
        onChange={(event) => setAgentId(event.target.value)}
        className="mb-2 w-full rounded-lg border border-white/12 bg-black/30 px-2 py-1 text-xs mobile:min-h-11"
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
