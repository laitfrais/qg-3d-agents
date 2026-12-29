"use client";

import { Billboard, Text, useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CHARACTER_URLS, modelFor } from "@/lib/character-models";
import { getRuntime, localReplyNote, speakerAgentId, waitingAgentIds, walkPhase } from "@/lib/office-sim";
import { isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { AgentRecord, DisplayStatus } from "@/lib/types";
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
  const aerial = useQgStore((state) => state.cameraMode === "aerial");
  const state = useQgStore((store) => store.states[agent.id]);
  const staleHours = useQgStore((store) => store.staleHours);
  const demoMode = useQgStore((store) => store.demoMode);
  const stale = !demoMode && isStale(state?.observedAt, staleHours);
  const [shown, setShown] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [pose, setPose] = useState<"idle" | "walk" | "sit" | "talk" | "type">("idle");

  const display: DisplayStatus = useMemo(() => {
    if (!state) return "waiting_work";
    const live = effectiveLiveStatus(state.status, state.observedAt);
    if (live === "error") return "error";
    return live;
  }, [state]);

  useFrame(({ clock }) => {
    const runtime = getRuntime(agent.id);
    if (!group.current || !runtime) return;
    group.current.visible = runtime.visible;
    if (shown !== runtime.visible) setShown(runtime.visible);
    group.current.position.set(runtime.x, 0, runtime.z);
    group.current.rotation.y = runtime.yaw;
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
    void walkPhase;
    if (ring.current) {
      const pulse = runtime.donePulseUntil > Date.now();
      ring.current.visible = pulse;
      const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.12;
      ring.current.scale.setScalar(s);
    }
  });

  const runtime = getRuntime(agent.id);
  const absent = !runtime?.visible;
  const note = localReplyNote(agent.id);
  const inQueue = waitingAgentIds().includes(agent.id);
  const speaking = speakerAgentId() === agent.id;
  const labelStatus: DisplayStatus = absent && display !== "working" && display !== "needs_input" ? "absent" : display;

  return (
    <group
      ref={group}
      onClick={(event) => {
        event.stopPropagation();
        selectAgent(agent.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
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
        <CharacterModel url={modelFor(agent.externalId)} look={agent.look} pose={pose} />
      </Suspense>

      {shown ? (
        <Billboard position={[0, 2.15, 0]}>
          {inQueue ? (
            <Suspense fallback={null}>
              <PhotoBadge
                url={`/avatars/${agent.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.png`}
                y={aerial ? 0.72 : 0.42}
              />
            </Suspense>
          ) : null}
          <Text fontSize={aerial ? 0.42 : 0.16} color={stale ? "#9ca3af" : "#f4f7fb"} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#101826">
            {agent.name}
          </Text>
          <Text
            position={[0, aerial ? -0.38 : -0.2, 0]}
            fontSize={aerial ? 0.32 : 0.13}
            color={STATUS_COLOR[labelStatus]}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.01}
            outlineColor="#101826"
          >
            {note ?? (stale ? "Silencieux" : STATUS_LABEL[labelStatus])}
          </Text>
          {state?.needsInput && !note ? (
            <Text position={[0, aerial ? 0.42 : 0.28, 0]} fontSize={aerial ? 0.46 : 0.28} color="#f0b429" anchorX="center" outlineWidth={0.02} outlineColor="#0b1220">
              ?
            </Text>
          ) : null}
          {labelStatus === "error" ? (
            <Text position={[0.42, 0.1, 0]} fontSize={0.28} color="#f07178" anchorX="center">
              !
            </Text>
          ) : null}
          {speaking && (state?.question || state?.summary) ? (
            <Text position={[0, aerial ? -0.82 : -0.48, 0]} fontSize={aerial ? 0.2 : 0.12} color="#fff4d6" anchorX="center" maxWidth={3.6}>
              {state.question || state.summary}
            </Text>
          ) : null}
          {runtime?.badge === "consigne de Léo" ? (
            <Text position={[0, aerial ? -0.82 : -0.48, 0]} fontSize={0.14} color="#f8e7b0" anchorX="center">
              consigne de Léo
            </Text>
          ) : null}
          {hovered && state?.summary && !speaking ? (
            <Text position={[0, aerial ? -0.78 : -0.42, 0]} fontSize={aerial ? 0.22 : 0.12} color="#e8eef8" anchorX="center" maxWidth={4}>
              {state.summary}
            </Text>
          ) : null}
        </Billboard>
      ) : null}
    </group>
  );
}

function PhotoBadge({ url, y }: { url: string; y: number }) {
  const texture = useLoader(THREE.TextureLoader, url);
  return (
    <mesh position={[0, y, 0]}>
      <circleGeometry args={[0.22, 24]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}
