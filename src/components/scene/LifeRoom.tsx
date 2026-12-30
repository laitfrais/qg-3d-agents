"use client";

/* « Vie de Léo » : the home-like room where the VP team handles personal life. */

import { Text } from "@react-three/drei";
import { WallMounted } from "./wall-view";

function Calendar() {
  return (
    <WallMounted position={[-10.62, 1.85, 1.4]} rotationY={Math.PI / 2} halfWidth={0.55} top={0.5}>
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
      <pointLight position={[-10.1, 1.4, -4.6]} intensity={1.4} distance={4} color="#ffb866" />
      <Calendar />
    </group>
  );
}
