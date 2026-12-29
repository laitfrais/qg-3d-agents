"use client";

import { Text, useTexture } from "@react-three/drei";
import { Suspense } from "react";

export function BrandMark({
  url,
  label,
  position,
  rotationY = 0,
  width = 1.15,
  height,
  color = "#f8fafc",
}: {
  url: string;
  label: string;
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  color?: string;
}) {
  const logoH = height ?? width;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0, -0.02]}>
        <planeGeometry args={[width + 0.18, logoH + 0.42]} />
        <meshStandardMaterial color="#0b1220" roughness={0.6} />
      </mesh>
      <Suspense fallback={null}>
        <Logo url={url} width={width} height={logoH} />
      </Suspense>
      <Text position={[0, -logoH * 0.62 - 0.08, 0.02]} fontSize={0.16} color={color} anchorX="center" anchorY="middle" maxWidth={width + 0.4}>
        {label}
      </Text>
    </group>
  );
}

function Logo({ url, width, height }: { url: string; width: number; height: number }) {
  const texture = useTexture(url);
  return (
    <mesh position={[0, 0.08, 0.01]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} transparent />
    </mesh>
  );
}

export function DoorPlate({
  label,
  position,
  rotationY = 0,
  color,
}: {
  label: string;
  position: [number, number, number];
  rotationY?: number;
  color: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh>
        <boxGeometry args={[Math.max(1.8, label.length * 0.16), 0.38, 0.06]} />
        <meshStandardMaterial color="#1a140e" roughness={0.55} />
      </mesh>
      <Text position={[0, 0, 0.04]} fontSize={0.16} color={color} anchorX="center" anchorY="middle" maxWidth={2.6}>
        {label}
      </Text>
    </group>
  );
}
