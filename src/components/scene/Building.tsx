"use client";

import { useMemo, useRef, type RefObject } from "react";
import { WALLS } from "@/lib/building-plan";
import { DESKS, MAILBOXES, STATIC_PROPS } from "@/lib/office-plan";
import { getMailboxFlags } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { InstancedBoxes, type BoxInstance } from "./InstancedBoxes";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const FLOORS: Array<{ x: number; z: number; w: number; d: number; color: string }> = [
  { x: -20, z: -12.25, w: 13.6, d: 16.1, color: "#c4a574" },
  { x: -20, z: 3.5, w: 13.6, d: 14.6, color: "#b7c0c8" },
  { x: -20, z: 15.6, w: 13.6, d: 9.4, color: "#d9cbb3" },
  { x: 20, z: -9.6, w: 13.6, d: 21.4, color: "#3d4654" },
  { x: 20, z: 10.6, w: 13.6, d: 19.4, color: "#d5dde4" },
  { x: -8.65, z: -14.5, w: 8.1, d: 11.6, color: "#8d7a68" },
  { x: 0, z: -14.5, w: 8.6, d: 11.6, color: "#7d8794" },
  { x: 8.65, z: -14.5, w: 8.1, d: 11.6, color: "#6d5c4d" },
  { x: 0, z: 6.2, w: 25.4, d: 30.4, color: "#cbb892" },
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

  const desks = useMemo<BoxInstance[]>(
    () =>
      DESKS.map((desk) => ({
        x: desk.x,
        y: 0.74,
        z: desk.z,
        sx: 1.4,
        sy: 0.08,
        sz: 0.7,
        rotY: desk.rotY,
      })),
    [],
  );
  const legs = useMemo<BoxInstance[]>(
    () =>
      DESKS.flatMap((desk) => {
        const ox = Math.cos(desk.rotY) * 0.55;
        const oz = -Math.sin(desk.rotY) * 0.55;
        return [
          { x: desk.x + ox, y: 0.36, z: desk.z + oz, sx: 0.06, sy: 0.72, sz: 0.06 },
          { x: desk.x - ox, y: 0.36, z: desk.z - oz, sx: 0.06, sy: 0.72, sz: 0.06 },
        ];
      }),
    [],
  );
  const chairs = useMemo<BoxInstance[]>(
    () =>
      DESKS.map((desk) => ({
        x: desk.seatX,
        y: 0.46,
        z: desk.seatZ,
        sx: 0.42,
        sy: 0.08,
        sz: 0.42,
        rotY: desk.rotY,
      })),
    [],
  );
  const monitors = useMemo<BoxInstance[]>(
    () =>
      DESKS.map((desk) => ({
        x: desk.x,
        y: 1.05,
        z: desk.z,
        sx: 0.46,
        sy: 0.32,
        sz: 0.04,
        rotY: desk.rotY,
      })),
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
          key={`${floor.x}-${floor.z}`}
          position={[floor.x, 0.01, floor.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[floor.w, floor.d]} />
          <meshStandardMaterial color={floor.color} roughness={0.9} />
        </mesh>
      ))}

      <mesh position={[0, 0.03, 6.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[10, 7]} />
        <meshStandardMaterial color="#3f7a45" />
      </mesh>
      <mesh position={[0, 0.04, 6.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.4, 2.55, 24]} />
        <meshStandardMaterial color="#f2f2f2" />
      </mesh>
      <mesh position={[0, 0.06, 17]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.6, 4.6]} />
        <meshStandardMaterial color="#3aa0d8" roughness={0.2} metalness={0.1} />
      </mesh>

      <InstancedBoxes items={walls} color="#efeae1" castShadow receiveShadow />
      <InstancedBoxes items={desks} color="#8a5a34" castShadow />
      <InstancedBoxes items={legs} color="#5c3b24" />
      <InstancedBoxes items={chairs} color="#2f3d52" />
      <InstancedBoxes items={monitors} color="#1b2430" />

      {STATIC_PROPS.map((prop) => (
        <mesh
          key={prop.id}
          position={[(prop.minX + prop.maxX) / 2, prop.height / 2, (prop.minZ + prop.maxZ) / 2]}
          castShadow={prop.kind !== "pool"}
        >
          <boxGeometry args={[prop.maxX - prop.minX, prop.height, prop.maxZ - prop.minZ]} />
          <meshStandardMaterial color={prop.color} roughness={0.7} />
        </mesh>
      ))}

      {showCeiling ? (
        <>
          <mesh position={[-20, 3.15, 0]} receiveShadow>
            <boxGeometry args={[13.8, 0.12, 40.6]} />
            <meshStandardMaterial color="#f7f4ee" />
          </mesh>
          <mesh position={[20, 3.15, 0]}>
            <boxGeometry args={[13.8, 0.12, 40.6]} />
            <meshStandardMaterial color="#f7f4ee" />
          </mesh>
          <mesh position={[0, 3.15, -14.5]}>
            <boxGeometry args={[26.2, 0.12, 11.8]} />
            <meshStandardMaterial color="#f7f4ee" />
          </mesh>
        </>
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
