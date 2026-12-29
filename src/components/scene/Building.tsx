"use client";

import { Billboard, Text } from "@react-three/drei";
import { useMemo, useRef, type RefObject } from "react";
import { ROOM_STYLE, WALLS } from "@/lib/building-plan";
import { LEO_LOOK } from "@/lib/avatar-looks";
import { MAILBOXES } from "@/lib/office-plan";
import { getMailboxFlags } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { InstancedBoxes, type BoxInstance } from "./InstancedBoxes";
import { Furniture } from "./Furniture";
import { CharacterModel } from "./CharacterModel";
import { LEO_MODEL } from "@/lib/character-models";
import { BrandMark, DoorPlate } from "./BrandMark";
import { LeoDesk } from "./LeoDesk";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const FLOORS: Array<{ id: string; x: number; z: number; w: number; d: number; style: string }> = [
  { id: "corridor-n", x: 0, z: -7.0, w: 53.2, d: 3.0, style: "corridor" },
  { id: "corridor-s", x: 0, z: 8.2, w: 53.2, d: 5.6, style: "corridor" },
  { id: "corridor-w", x: -22.4, z: 15.6, w: 8.6, d: 9.2, style: "corridor" },
  { id: "corridor-e", x: 22.4, z: 15.6, w: 8.6, d: 9.2, style: "corridor" },
  { id: "leo-approach", x: 0, z: 4.35, w: 10.6, d: 2.3, style: "corridor" },
  { id: "leo-alcove", x: 0, z: -4.85, w: 10.6, d: 1.3, style: "corridor" },
  { id: "vilaoui", x: -17.5, z: -14.4, w: 18.2, d: 11.6, style: "vilaoui" },
  { id: "bedrock-pala", x: 13.15, z: -14.4, w: 9.3, d: 11.6, style: "palajava" },
  { id: "bedrock-ng", x: 22.35, z: -14.4, w: 9.1, d: 11.6, style: "bedrock-ng" },
  { id: "direction", x: -16.0, z: 0, w: 21.0, d: 10.6, style: "direction" },
  { id: "leo", x: 0, z: -0.5, w: 10.6, d: 7.2, style: "leo" },
  { id: "palajava", x: 16.0, z: 0, w: 21.0, d: 10.6, style: "palajava" },
  { id: "recube", x: 0, z: 15.7, w: 35.6, d: 8.8, style: "recube" },
];

const FLOOR_COLOR: Record<string, string> = {
  corridor: ROOM_STYLE.corridor.floor,
  vilaoui: ROOM_STYLE.vilaoui.floor,
  palajava: ROOM_STYLE.palajava.floor,
  "bedrock-ng": "#16142e",
  direction: ROOM_STYLE.direction.floor,
  leo: ROOM_STYLE.leo.floor,
  recube: ROOM_STYLE.recube.floor,
};

const LIGHTS: Array<{ x: number; z: number; color: string }> = [
  { x: 0, z: -0.4, color: ROOM_STYLE.leo.light },
  { x: -16.0, z: 0, color: ROOM_STYLE.direction.light },
  { x: -17.5, z: -14.4, color: ROOM_STYLE.vilaoui.light },
  { x: 13.2, z: -14.4, color: ROOM_STYLE.palajava.light },
  { x: 22.2, z: -14.4, color: "#d9d7ff" },
  { x: 16.0, z: 0, color: ROOM_STYLE.palajava.light },
  { x: 0, z: 15.7, color: ROOM_STYLE.recube.light },
  { x: 0, z: 8.2, color: ROOM_STYLE.corridor.light },
];

function wallStyle(id: string): string {
  if (id.startsWith("leo")) return ROOM_STYLE.leo.wall;
  if (id.startsWith("vilaoui")) return ROOM_STYLE.vilaoui.wall;
  if (id.startsWith("java")) return ROOM_STYLE.palajava.wall;
  if (id === "bedrock-s-b" || id.startsWith("bedrock-ng")) return ROOM_STYLE["bedrock-ng"].wall;
  if (id.startsWith("bedrock")) return ROOM_STYLE.bedrock.wall;
  if (id.startsWith("recube")) return ROOM_STYLE.recube.wall;
  if (id.startsWith("dir")) return ROOM_STYLE.direction.wall;
  return "#e7e1d6";
}

function cutaway(id: string): boolean {
  return id.includes("-s-") || id.startsWith("leo-s") || id === "outer-s";
}

function glassWall(id: string): boolean {
  return id.startsWith("leo-s") || id.startsWith("leo-e") || id.startsWith("dir-e") || id.startsWith("java-s");
}

export function Building() {
  const cameraMode = useQgStore((state) => state.cameraMode);
  const showCeiling = cameraMode === "fpv" || cameraMode === "desk";
  const aerial = cameraMode !== "fpv" && cameraMode !== "desk";
  const walls = useMemo<BoxInstance[]>(
    () =>
      WALLS.filter((segment) => !glassWall(segment.id)).map((segment) => {
        const len = Math.hypot(segment.bx - segment.ax, segment.bz - segment.az);
        const height = aerial && cutaway(segment.id) ? 1.05 : segment.height;
        return {
          x: (segment.ax + segment.bx) / 2,
          y: height / 2,
          z: (segment.az + segment.bz) / 2,
          sx: segment.thickness,
          sy: height,
          sz: Math.max(len, 0.05),
          rotY: Math.atan2(segment.bx - segment.ax, segment.bz - segment.az),
          color: wallStyle(segment.id),
        };
      }),
    [aerial],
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
        <mesh key={floor.id} position={[floor.x, 0.01, floor.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[floor.w, floor.d]} />
          <meshStandardMaterial color={FLOOR_COLOR[floor.style]} roughness={floor.style === "leo" ? 0.62 : 0.88} />
        </mesh>
      ))}
      <Parquet />

      <InstancedBoxes items={walls} color="#efeae1" castShadow receiveShadow />
      <GlassPartitions aerial={aerial} />
      <Furniture />
      <LeoDesk />
      <CeilingLights />
      <StickyNotes />

      <LeoAvatar />
      <GrokTerminal />

      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Salle Vilaoui" position={[-26.7, 1.7, -14.4]} rotationY={Math.PI / 2} color="#c7d2fe" />
      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Vilaoui" position={[-17.5, 1.75, -20.2]} width={1.25} color="#c7d2fe" />
      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Vilaoui" position={[-18.2, 1.55, -8.62]} rotationY={Math.PI} width={0.7} color="#c7d2fe" />
      <DoorPlate label="Salle Vilaoui" position={[-18.2, 2.15, -8.35]} color="#818cf8" />

      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium Bedrock" position={[13.2, 1.75, -20.2]} width={1.2} color="#ffd7bf" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory Bedrock" position={[22.2, 1.75, -20.2]} width={1.2} color="#d9d7ff" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium Bedrock" position={[8.55, 1.7, -14.4]} rotationY={Math.PI / 2} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[12.4, 1.55, -8.62]} rotationY={Math.PI} width={0.7} color="#ffd7bf" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory Bedrock" position={[26.7, 1.7, -14.4]} rotationY={-Math.PI / 2} color="#d9d7ff" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory" position={[23.4, 1.55, -8.62]} rotationY={Math.PI} width={0.7} color="#d9d7ff" />
      <DoorPlate label="Paladium Bedrock" position={[13.2, 2.15, -8.35]} color="#ff5c00" />
      <DoorPlate label="NationsGlory Bedrock" position={[22.2, 2.15, -8.35]} color="#6864ff" />
      <mesh position={[17.7, 0.04, -14.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.18, 11.2]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>

      <BrandMark url="/brand/paladium/logo-icon.png" label="Salle PalaJava" position={[16.0, 1.75, -5.22]} width={1.25} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[26.7, 1.7, 0]} rotationY={-Math.PI / 2} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[17.2, 1.55, 5.38]} rotationY={Math.PI} width={0.7} color="#ffd7bf" />
      <DoorPlate label="Salle PalaJava" position={[17.2, 2.15, 5.72]} color="#ff5c00" />

      <BrandMark url="/brand/recube/logo-horizontal.png" label="Salle Recube" position={[-17.7, 1.7, 15.7]} rotationY={Math.PI / 2} width={2.3} height={0.58} />
      <BrandMark url="/brand/recube/logo-icon.png" label="Salle Recube" position={[0, 1.75, 20.28]} rotationY={Math.PI} width={1.35} color="#ddd6fe" />
      <BrandMark url="/brand/recube/logo-horizontal.png" label="Recube" position={[-8, 1.7, 20.28]} rotationY={Math.PI} width={2.4} height={0.6} />
      <BrandMark url="/brand/recube/logo-icon.png" label="Recube" position={[-2.3, 1.7, 11.28]} width={0.85} color="#ddd6fe" />
      <DoorPlate label="Salle Recube" position={[0, 2.2, 10.95]} color="#7c3aed" />

      <DoorPlate label="Bureau de Léo" position={[0, 2.05, 3.38]} color="#f8e7b0" />
      <DoorPlate label="Antichambre Direction" position={[-18.2, 2.15, 5.72]} color="#cbd5e1" />

      {LIGHTS.map((light) => (
        <pointLight key={`${light.x}-${light.z}`} position={[light.x, 2.7, light.z]} intensity={16} distance={14} color={light.color} />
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

function Parquet() {
  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#6b4a2e";
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const shade = 92 + ((row * 17 + col * 11) % 28);
        ctx.fillStyle = `rgb(${shade + 28}, ${shade - 8}, ${shade - 36})`;
        ctx.fillRect(col * 64 + (row % 2) * 8, row * 32, 60, 28);
      }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6, 4);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, []);
  if (!texture) return null;
  return (
    <mesh position={[0, 0.02, -0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[10.4, 7.0]} />
      <meshStandardMaterial map={texture} roughness={0.55} />
    </mesh>
  );
}

function GlassPartitions({ aerial }: { aerial: boolean }) {
  const segments = WALLS.filter((segment) => glassWall(segment.id));
  return (
    <group>
      {segments.map((segment) => {
        const len = Math.hypot(segment.bx - segment.ax, segment.bz - segment.az);
        const height = aerial && cutaway(segment.id) ? 1.05 : segment.height;
        return (
          <mesh
            key={segment.id}
            position={[(segment.ax + segment.bx) / 2, height / 2, (segment.az + segment.bz) / 2]}
            rotation={[0, Math.atan2(segment.bx - segment.ax, segment.bz - segment.az), 0]}
          >
            <boxGeometry args={[0.04, height, Math.max(len, 0.05)]} />
            <meshPhysicalMaterial color="#dbeafe" transparent opacity={0.16} roughness={0.08} metalness={0.05} />
          </mesh>
        );
      })}
    </group>
  );
}

function CeilingLights() {
  const spots: Array<[number, number]> = [
    [0, -1.2],
    [0, 2.2],
    [-3.2, -1.4],
    [3.2, -1.4],
    [0, 7.4],
  ];
  return (
    <group>
      {spots.map(([x, z]) => (
        <group key={`${x}-${z}`} position={[x, 3.05, z]}>
          <mesh>
            <boxGeometry args={[0.7, 0.06, 0.22]} />
            <meshStandardMaterial color="#fff7ed" emissive="#ffe7c2" emissiveIntensity={0.35} />
          </mesh>
          <pointLight position={[0, -0.2, 0]} intensity={3.2} distance={6} color="#ffe2bf" />
        </group>
      ))}
    </group>
  );
}

function StickyNotes() {
  const notes: Array<[number, number, number, string]> = [
    [5.15, 1.7, -1.6, "#f9a8d4"],
    [5.15, 1.95, -0.9, "#fde68a"],
    [-5.15, 1.65, -1.4, "#93c5fd"],
    [-5.15, 1.9, -0.6, "#86efac"],
  ];
  return (
    <group>
      {notes.map(([x, y, z, color]) => (
        <mesh key={`${x}-${y}`} position={[x, y, z]} rotation={[0, x > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
          <planeGeometry args={[0.28, 0.28]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </group>
  );
}

function LeoAvatar() {
  const deskView = useQgStore((state) => state.cameraMode === "desk");
  if (deskView) return null;
  return (
    <group position={[0, 0, -2.62]} rotation={[0, 0, 0]}>
      <CharacterModel url={LEO_MODEL} look={LEO_LOOK} pose="sit" />
      <Billboard position={[0, 2.2, 0]}>
        <Text fontSize={0.18} color="#f8e7b0" anchorX="center" outlineWidth={0.012} outlineColor="#0b1220">
          Léo
        </Text>
      </Billboard>
    </group>
  );
}

function GrokTerminal() {
  const openDesk = useQgStore((state) => state.openDesk);
  return (
    <group
      position={[1.55, 0, -3.15]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("grok");
      }}
    >
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.55, 1.1, 0.28]} />
        <meshStandardMaterial color="#1b2430" />
      </mesh>
      <mesh position={[0, 0.82, 0.15]}>
        <boxGeometry args={[0.4, 0.28, 0.02]} />
        <meshStandardMaterial color="#5b8cff" emissive="#1d4ed8" emissiveIntensity={0.4} />
      </mesh>
      <Billboard position={[0, 1.28, 0]}>
        <Text fontSize={0.12} color="#dbeafe" anchorX="center" outlineWidth={0.01} outlineColor="#0b1220">
          Grok Bot
        </Text>
      </Billboard>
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
