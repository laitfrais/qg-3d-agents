"use client";

/* « Vie de Léo » : the home-like room where Margot handles personal life. */

import { Text } from "@react-three/drei";
import { WALLS } from "@/lib/building-plan";
import { useWallHeights, WallMounted } from "./wall-view";

function Box({ at, size, color }: { at: [number, number, number]; size: [number, number, number]; color: string }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  );
}

/** The Recube side wall is purple: a warm lining on this room's face of it. */
function Lining() {
  const heightOf = useWallHeights();
  const wall = WALLS.find((segment) => segment.id === "recube-e");
  if (!wall) return null;
  const height = heightOf(wall);
  return <Box at={[9.365, height / 2, 7.8]} size={[0.02, height, 5.7]} color="#e8b98a" />;
}

function Calendar() {
  return (
    <WallMounted position={[12.63, 1.5, 7.9]} rotationY={-Math.PI / 2} halfWidth={0.55} top={0.5}>
      <mesh>
        <planeGeometry args={[1.1, 1.0]} />
        <meshStandardMaterial color="#fffaf0" />
      </mesh>
      <mesh position={[0, 0.38, 0.005]}>
        <planeGeometry args={[1.1, 0.24]} />
        <meshStandardMaterial color="#c8553d" />
      </mesh>
      <Text position={[0, 0.38, 0.012]} fontSize={0.13} color="#fffaf0" anchorX="center" anchorY="middle">
        Calendrier
      </Text>
      {Array.from({ length: 20 }, (_, day) => (
        <mesh key={day} position={[-0.36 + (day % 5) * 0.18, 0.14 - Math.floor(day / 5) * 0.17, 0.006]}>
          <planeGeometry args={[0.13, 0.12]} />
          <meshStandardMaterial color={day === 8 ? "#e07a5f" : day === 17 ? "#81b29a" : "#e7ddcb"} />
        </mesh>
      ))}
    </WallMounted>
  );
}

export function LifeRoom() {
  return (
    <group>
      <Lining />
      <pointLight position={[9.9, 1.4, 6.9]} intensity={3} distance={4} color="#ffb866" />
      <Calendar />
    </group>
  );
}
