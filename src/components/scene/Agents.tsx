"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CHARACTER_URLS, modelFor } from "@/lib/character-models";
import { getRuntime, speakerAgentId, waitingAgentIds } from "@/lib/office-sim";
import { isStale } from "@/lib/display";
import { shortSubject } from "@/lib/label-title";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus, showsSilent } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { AgentRecord, DisplayStatus } from "@/lib/types";
import { AgentLabel } from "./AgentLabel";
import { CharacterModel } from "./CharacterModel";

CHARACTER_URLS.forEach((url) => useGLTF.preload(url));

export function Agents() {
  const agents = useQgStore((state) => state.agents);
  return (
    <group>
      {agents.filter((agent) => !agent.hidden).map((agent) => (
        <AgentFigure key={agent.id} agent={agent} />
      ))}
    </group>
  );
}

function AgentFigure({ agent }: { agent: AgentRecord }) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const selected = useQgStore((state) => state.selectedAgentId === agent.id);
  const state = useQgStore((store) => store.states[agent.id]);
  const staleHours = useQgStore((store) => store.staleHours);
  const demoMode = useQgStore((store) => store.demoMode);
  const stale = !demoMode && isStale(state?.observedAt, staleHours);
  const [shown, setShown] = useState(true);
  const [pose, setPose] = useState<"idle" | "walk" | "sit" | "talk" | "type">("idle");

  const display: DisplayStatus = useMemo(() => {
    if (!state) return "waiting_work";
    const live = effectiveLiveStatus(state.status, state.observedAt);
    if (live === "error") return "error";
    return live;
  }, [state]);

  useFrame(({ clock }, dt) => {
    const runtime = getRuntime(agent.id);
    if (!group.current) return;
    if (!runtime) {
      // No desk in the plan: never drawn (the origin is in Léo's office).
      group.current.visible = false;
      if (shown) setShown(false);
      return;
    }
    group.current.visible = runtime.visible;
    if (shown !== runtime.visible) setShown(runtime.visible);
    group.current.position.set(runtime.x, 0, runtime.z);
    // Turn through the corners instead of flipping (shortest way round).
    const turn = Math.atan2(Math.sin(runtime.yaw - group.current.rotation.y), Math.cos(runtime.yaw - group.current.rotation.y));
    group.current.rotation.y += turn * (1 - Math.exp(-dt * 10));
    const speaking = speakerAgentId() === agent.id;
    const next =
      runtime.pose === "walk"
        ? "walk"
        : speaking
          ? "talk"
          : runtime.pose === "sit" && state?.status === "working"
            ? "type"
            : runtime.pose === "sit"
              ? "sit"
              : "idle";
    if (next !== pose) setPose(next);
    if (ring.current) {
      const pulse = runtime.donePulseUntil > Date.now();
      ring.current.visible = pulse;
      const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.12;
      ring.current.scale.setScalar(s);
    }
  });

  const runtime = getRuntime(agent.id);
  const absent = !runtime?.visible;
  const note = state?.reason === "replied";
  const speaking = speakerAgentId() === agent.id;
  const queued = waitingAgentIds().includes(agent.id);
  const labelStatus: DisplayStatus = absent && display !== "working" && display !== "needs_input" ? "absent" : display;
  const subject =
    runtime?.badge === "consigne de Léo"
      ? "Consigne de Léo"
      : shortSubject((labelStatus === "needs_input" ? state?.question : null) || state?.summary);

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        selectAgent(agent.id);
      }}
    >
      <mesh ref={ring} position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.38, 0.5, 24]} />
        <meshBasicMaterial color="#7c3aed" transparent opacity={0.85} />
      </mesh>
      {selected ? (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.6, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ) : null}

      <Suspense fallback={null}>
        <CharacterModel
          url={modelFor(agent.externalId)}
          look={agent.look}
          pose={pose}
          walked={() => getRuntime(agent.id)?.walkDistance ?? 0}
        />
      </Suspense>

      {shown ? (
        <AgentLabel
          agent={agent}
          status={note ? "Réponse transmise" : showsSilent(labelStatus, stale) ? "Silencieux" : STATUS_LABEL[labelStatus]}
          color={showsSilent(labelStatus, stale) ? "#9ca3af" : STATUS_COLOR[labelStatus]}
          subject={subject}
          height={pose === "sit" || pose === "type" ? 1.62 : 1.99}
          emphasis={queued && !speaking ? 0.86 : 1}
          rank={speaking ? 0 : queued ? 1 : 2}
        />
      ) : null}
    </group>
  );
}
