"use client";

import { Billboard, Text } from "@react-three/drei";
import { useMemo, useRef, type RefObject } from "react";
import { ROOM_STYLE, WALLS, ZONE_LABELS } from "@/lib/building-plan";
import { LEO_LOOK } from "@/lib/avatar-looks";
import { MAILBOXES } from "@/lib/office-plan";
import { getMailboxFlags } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { InstancedBoxes, type BoxInstance } from "./InstancedBoxes";
import { Furniture } from "./Furniture";
import { CharacterModel } from "./CharacterModel";
import { LEO_MODEL } from "@/lib/character-models";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const FLOORS: Array<{ id: string; x: number; z: number; w: number; d: number }> = [
  { id: "corridor-n", x: 0, z: -7.0, w: 53.2, d: 3.0 },
  { id: "corridor-s", x: 0, z: 8.2, w: 53.2, d: 5.6 },
  { id: "corridor-w", x: -22.4, z: 15.6, w: 8.6, d: 9.2 },
  { id: "corridor-e", x: 22.4, z: 15.6, w: 8.6, d: 9.2 },
  { id: "vilaoui", x: -17.5, z: -14.4, w: 18.2, d: 11.6 },
  { id: "bedrock", x: 17.5, z: -14.4, w: 18.2, d: 11.6 },
  { id: "direction", x: -17.5, z: 0, w: 18.2, d: 10.6 },
  { id: "leo", x: 0, z: 0, w: 16.2, d: 10.6 },
  { id: "palajava", x: 17.5, z: 0, w: 18.2, d: 10.6 },
  { id: "recube", x: 0, z: 15.7, w: 35.6, d: 8.8 },
];

const PLATES: Array<{ label: string; x: number; z: number; color: string }> = [
  { label: "Bureau de Léo", x: 0, z: 5.9, color: ROOM_STYLE.leo.accent },
  { label: ZONE_LABELS.direction, x: -18.2, z: 5.9, color: ROOM_STYLE.direction.accent },
  { label: ZONE_LABELS.vilaoui, x: -18.2, z: -8.1, color: ROOM_STYLE.vilaoui.accent },
  { label: ZONE_LABELS.bedrock, x: 17.2, z: -8.1, color: ROOM_STYLE.bedrock.accent },
  { label: ZONE_LABELS.palajava, x: 17.2, z: 5.9, color: ROOM_STYLE.palajava.accent },
  { label: ZONE_LABELS.recube, x: 0, z: 11.5, color: ROOM_STYLE.recube.accent },
];

const LIGHTS: Array<{ x: number; z: number; color: string }> = [
  { x: 0, z: 0, color: ROOM_STYLE.leo.light },
  { x: -17.5, z: 0, color: ROOM_STYLE.direction.light },
  { x: -17.5, z: -14.4, color: ROOM_STYLE.vilaoui.light },
  { x: 17.5, z: -14.4, color: ROOM_STYLE.bedrock.light },
  { x: 17.5, z: 0, color: ROOM_STYLE.palajava.light },
  { x: 0, z: 15.7, color: ROOM_STYLE.recube.light },
  { x: 0, z: 8.2, color: ROOM_STYLE.corridor.light },
];

export function Building() {
  const showCeiling = useQgStore((state) => state.cameraMode === "fpv");
  const walls = useMemo<BoxInstance[]>(
    () =>
      WALLS.map((segment) => {
        const len = Math.hypot(segment.bx - segment.ax, segment.bz - segment.az);
        return {
          x: (segment.ax + segment.bx) / 2,
          y: segment.height / 2,
          z: (segment.az + segment.bz) / 2,
          sx: segment.thickness,
          sy: segment.height,
          sz: Math.max(len, 0.05),
          rotY: Math.atan2(segment.bx - segment.ax, segment.bz - segment.az),
          color: segment.exterior ? "#e7e1d6" : "#f3efe6",
        };
      }),
    [],
  );

  const flagL = useRef<THREE.Mesh>(null);
  const flagR = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const flags = getMailboxFlags();
    if (flagL.current) flagL.current.rotation.z = flags["mailbox-reception"] ? -0.9 : 0.2;
    if (flagR.current) flagR.current.rotation.z = flags["mailbox-kitchen"] ? -0.9 : 0.2;
  });

  return (
    <group>
      <mesh position={[0, -1.6, 0]} receiveShadow>
        <cylinderGeometry args={[36, 30, 3.2, 28]} />
        <meshStandardMaterial color="#6d5a45" roughness={0.95} />
      </mesh>
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[35.2, 36]} />
        <meshStandardMaterial color="#6f8f55" roughness={1} />
      </mesh>

      {FLOORS.map((floor) => (
        <mesh
          key={floor.id}
          position={[floor.x, 0.01, floor.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[floor.w, floor.d]} />
          <meshStandardMaterial color={ROOM_STYLE[floor.id.startsWith("corridor") ? "corridor" : floor.id].floor} roughness={0.88} />
        </mesh>
      ))}

      <InstancedBoxes items={walls} color="#efeae1" castShadow receiveShadow />
      <Furniture />

      <LeoAvatar />
      <ValidationPile />
      <GrokTerminal />
      <ProjectPanel x={14.5} z={-19.6} label="Paladium Bedrock" color="#34d399" />
      <ProjectPanel x={21.9} z={-19.6} label="NationsGlory Bedrock" color="#6ee7b7" />
      <ProjectPanel x={17.6} z={-4.9} label="Paladium Java" color="#f59e0b" />

      {PLATES.map((plate) => (
        <Billboard key={plate.label} position={[plate.x, 2.55, plate.z]}>
          <Text fontSize={0.38} color={plate.color} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#0b1220">
            {plate.label}
          </Text>
        </Billboard>
      ))}

      {LIGHTS.map((light) => (
        <pointLight key={`${light.x}-${light.z}`} position={[light.x, 2.7, light.z]} intensity={18} distance={16} color={light.color} />
      ))}

      {showCeiling ? (
        <mesh position={[0, 3.15, 0]}>
          <boxGeometry args={[53.6, 0.12, 40.6]} />
          <meshStandardMaterial color="#f7f4ee" />
        </mesh>
      ) : null}

      <MailboxFlag meshRef={flagL} x={MAILBOXES["mailbox-reception"].x} z={MAILBOXES["mailbox-reception"].z} />
      <MailboxFlag meshRef={flagR} x={MAILBOXES["mailbox-kitchen"].x} z={MAILBOXES["mailbox-kitchen"].z} />

      <Tree x={-30} z={-8} />
      <Tree x={30} z={4} />
      <Tree x={-28} z={18} />
      <Tree x={26} z={-20} />
      <Tree x={8} z={24} />
    </group>
  );
}

function LeoAvatar() {
  return (
    <group position={[0, 0, -2.2]} rotation={[0, 0, 0]}>
      <CharacterModel url={LEO_MODEL} look={LEO_LOOK} pose="sit" />
      <Billboard position={[0, 2.15, 0]}>
        <Text fontSize={0.28} color="#f8e7b0" anchorX="center" outlineWidth={0.015} outlineColor="#0b1220">
          Léo
        </Text>
      </Billboard>
    </group>
  );
}

function ValidationPile() {
  const pending = useQgStore((state) => state.validations.filter((item) => item.status === "pending").length);
  const openDesk = useQgStore((state) => state.openDesk);
  const height = Math.max(0.06, Math.min(0.7, pending * 0.08));
  return (
    <group
      position={[-0.85, 0.82, -1.35]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("validations");
      }}
    >
      <mesh castShadow>
        <boxGeometry args={[0.42, height, 0.32]} />
        <meshStandardMaterial color={pending > 0 ? "#d6b25e" : "#8a8175"} />
      </mesh>
      <Billboard position={[0, height / 2 + 0.28, 0]}>
        <Text fontSize={0.14} color="#f8e7b0" anchorX="center" outlineWidth={0.01} outlineColor="#0b1220">
          {pending} dossier{pending > 1 ? "s" : ""}
        </Text>
      </Billboard>
    </group>
  );
}

function GrokTerminal() {
  const openDesk = useQgStore((state) => state.openDesk);
  return (
    <group
      position={[1.15, 0, -1.7]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("grok");
      }}
    >
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.7, 1.1, 0.28]} />
        <meshStandardMaterial color="#1b2430" />
      </mesh>
      <mesh position={[0, 0.85, 0.15]}>
        <boxGeometry args={[0.52, 0.34, 0.02]} />
        <meshStandardMaterial color="#5b8cff" emissive="#1d4ed8" emissiveIntensity={0.4} />
      </mesh>
      <Billboard position={[0, 1.35, 0]}>
        <Text fontSize={0.16} color="#dbeafe" anchorX="center" outlineWidth={0.01} outlineColor="#0b1220">
          Grok Bot
        </Text>
      </Billboard>
    </group>
  );
}

function ProjectPanel({ x, z, label, color }: { x: number; z: number; label: string; color: string }) {
  return (
    <group position={[x, 1.7, z]}>
      <mesh>
        <boxGeometry args={[2.4, 0.7, 0.08]} />
        <meshStandardMaterial color="#0f172a" />
      </mesh>
      <Text position={[0, 0, 0.06]} fontSize={0.18} color={color} anchorX="center" anchorY="middle">
        {label}
      </Text>
    </group>
  );
}

function MailboxFlag({
  meshRef,
  x,
  z,
}: {
  meshRef: RefObject<THREE.Mesh | null>;
  x: number;
  z: number;
}) {
  return (
    <mesh ref={meshRef} position={[x + 0.28, 1.15, z]}>
      <boxGeometry args={[0.28, 0.04, 0.12]} />
      <meshStandardMaterial color="#e23b3b" />
    </mesh>
  );
}

function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.7, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.22, 1.4, 6]} />
        <meshStandardMaterial color="#6b4a2b" />
      </mesh>
      <mesh position={[0, 1.8, 0]} castShadow>
        <coneGeometry args={[1.1, 2.2, 7]} />
        <meshStandardMaterial color="#2f6b3c" />
      </mesh>
    </group>
  );
}
