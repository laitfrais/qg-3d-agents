"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { getRuntime, walkPhase } from "@/lib/office-sim";
import { isStale } from "@/lib/display";
import { STATUS_COLOR, STATUS_LABEL, effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import type { AgentRecord, DisplayStatus } from "@/lib/types";

export function Agents() {
  const agents = useQgStore((state) => state.agents);
  return (
    <group>
      {agents.map((agent) => (
        <AgentFigure key={agent.id} agent={agent} />
      ))}
    </group>
  );
}

function AgentFigure({ agent }: { agent: AgentRecord }) {
  const group = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const selectAgent = useQgStore((state) => state.selectAgent);
  const selected = useQgStore((state) => state.selectedAgentId === agent.id);
  const aerial = useQgStore((state) => state.cameraMode === "aerial");
  const state = useQgStore((store) => store.states[agent.id]);
  const staleHours = useQgStore((store) => store.staleHours);
  const demoMode = useQgStore((store) => store.demoMode);
  const look = agent.look;
  const stale = !demoMode && isStale(state?.observedAt, staleHours);
  const [shown, setShown] = useState(true);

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
    const phase = walkPhase(runtime);
    const swing = runtime.pose === "walk" ? Math.sin(phase) * 0.7 : 0;
    if (leftArm.current) leftArm.current.rotation.x = swing;
    if (rightArm.current) rightArm.current.rotation.x = -swing;
    if (leftLeg.current) leftLeg.current.rotation.x = runtime.pose === "sit" ? -1.15 : -swing;
    if (rightLeg.current) rightLeg.current.rotation.x = runtime.pose === "sit" ? -1.15 : swing;
    group.current.position.y = runtime.pose === "sit" ? 0.02 : 0;
    if (ring.current) {
      const pulse = runtime.donePulseUntil > Date.now();
      ring.current.visible = pulse;
      const s = 1 + Math.sin(clock.elapsedTime * 4) * 0.12;
      ring.current.scale.setScalar(s);
    }
  });

  const absent = !getRuntime(agent.id)?.visible;
  const labelStatus: DisplayStatus = absent && display !== "working" && display !== "needs_input" ? "absent" : display;
  const fade = stale || labelStatus === "absent" ? "#6b7280" : null;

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
        <meshBasicMaterial color="#5b8cff" transparent opacity={0.85} />
      </mesh>
      {selected ? (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.52, 0.6, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ) : null}

      <group ref={leftLeg} position={[-0.1, 0.72, 0]}>
        <mesh position={[0, -0.32, 0]} castShadow>
          <boxGeometry args={[0.14, 0.64, 0.16]} />
          <meshStandardMaterial color={fade ?? look.pants} />
        </mesh>
      </group>
      <group ref={rightLeg} position={[0.1, 0.72, 0]}>
        <mesh position={[0, -0.32, 0]} castShadow>
          <boxGeometry args={[0.14, 0.64, 0.16]} />
          <meshStandardMaterial color={fade ?? look.pants} />
        </mesh>
      </group>

      <mesh position={[0, 1.02, 0]} castShadow>
        <boxGeometry args={[0.42, 0.52, 0.26]} />
        <meshStandardMaterial color={fade ?? look.shirt} />
      </mesh>
      <mesh position={[0, 1.48, 0]} castShadow>
        <sphereGeometry args={[0.18, 10, 10]} />
        <meshStandardMaterial color={look.skin} />
      </mesh>
      <Hair look={look} />
      {look.glasses !== "none" ? (
        <mesh position={[0, 1.5, 0.16]}>
          <boxGeometry args={[look.glasses === "round" ? 0.28 : 0.3, 0.06, 0.04]} />
          <meshStandardMaterial color="#1b1b1b" />
        </mesh>
      ) : null}
      {look.beard !== "none" ? (
        <mesh position={[0, 1.38, 0.1]}>
          <boxGeometry args={[0.2, look.beard === "full" ? 0.12 : 0.06, 0.08]} />
          <meshStandardMaterial color={look.hair} />
        </mesh>
      ) : null}

      <group ref={leftArm} position={[-0.28, 1.22, 0]}>
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[0.1, 0.44, 0.1]} />
          <meshStandardMaterial color={fade ?? look.shirt} />
        </mesh>
      </group>
      <group ref={rightArm} position={[0.28, 1.22, 0]}>
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[0.1, 0.44, 0.1]} />
          <meshStandardMaterial color={fade ?? look.shirt} />
        </mesh>
      </group>

      {shown ? (
        <Billboard position={[0, 2.05, 0]}>
          <Text fontSize={aerial ? 0.42 : 0.16} color="#f4f7fb" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#101826">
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
            {stale ? "Silencieux" : STATUS_LABEL[labelStatus]}
          </Text>
        </Billboard>
      ) : null}
    </group>
  );
}

function Hair({ look }: { look: AgentRecord["look"] }) {
  if (look.hairStyle === "bald" && look.headwear === "none") return null;
  return (
    <group>
      {look.hairStyle !== "bald" ? (
        <mesh position={[0, look.hairStyle === "long" ? 1.5 : 1.58, look.hairStyle === "bun" ? -0.02 : 0]}>
          <sphereGeometry args={[look.hairStyle === "curly" ? 0.2 : 0.185, 8, 8]} />
          <meshStandardMaterial color={look.hair} />
        </mesh>
      ) : null}
      {look.hairStyle === "bun" ? (
        <mesh position={[0, 1.68, -0.12]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshStandardMaterial color={look.hair} />
        </mesh>
      ) : null}
      {look.hairStyle === "mohawk" ? (
        <mesh position={[0, 1.7, 0]}>
          <boxGeometry args={[0.06, 0.16, 0.28]} />
          <meshStandardMaterial color={look.hair} />
        </mesh>
      ) : null}
      {look.headwear === "cap" || look.headwear === "beret" ? (
        <mesh position={[0, 1.66, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 10]} />
          <meshStandardMaterial color={look.accent === "#d9e4f5" ? "#2c3d55" : look.accent} />
        </mesh>
      ) : null}
      {look.headwear === "beanie" ? (
        <mesh position={[0, 1.64, 0]}>
          <sphereGeometry args={[0.2, 8, 8]} />
          <meshStandardMaterial color="#3d4f6f" />
        </mesh>
      ) : null}
      {look.headwear === "headphones" ? (
        <mesh position={[0, 1.52, 0]} rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.2, 0.03, 6, 12]} />
          <meshStandardMaterial color="#222831" />
        </mesh>
      ) : null}
    </group>
  );
}
