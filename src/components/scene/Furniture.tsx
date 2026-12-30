"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { FURNITURE, type Furnishing } from "@/lib/furniture-plan";
import { SPEAK_SLOT } from "@/lib/office-plan";
import { useQgStore } from "@/lib/store";
import { WallMounted } from "./wall-view";

export function Fitted({
  url,
  height,
  width,
  position,
  rotationY = 0,
  tint,
}: {
  url: string;
  height?: number;
  width?: number;
  position: [number, number, number];
  rotationY?: number;
  tint?: string;
}) {
  const { scene } = useGLTF(url);
  const object = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!tint) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const next = materials.map((material) => {
        const clonedMaterial = material.clone();
        if ("color" in clonedMaterial) (clonedMaterial as THREE.MeshStandardMaterial).color.set(tint);
        return clonedMaterial;
      });
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = width ? width / Math.max(size.x, 0.001) : (height ?? 1) / Math.max(size.y, 0.001);
    cloned.scale.setScalar(scale);
    cloned.position.y = -box.min.y * scale;
    // The footprint middle lands on `position`: many models have a corner origin.
    const middle = box.getCenter(new THREE.Vector3());
    cloned.position.x = -middle.x * scale;
    cloned.position.z = -middle.z * scale;
    return cloned;
  }, [height, scene, tint, width]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <primitive object={object} />
    </group>
  );
}

function Box({ at, size, color, glow }: { at: [number, number, number]; size: [number, number, number]; color: string; glow?: string }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.75} emissive={glow ?? "#000000"} emissiveIntensity={glow ? 0.6 : 0} />
    </mesh>
  );
}

/*
 * Procedural pieces are modelled facing +Z, `w` along X and `d` along Z, then
 * turned by their rotY, so the footprint matches the furniture plan.
 */
function Custom({ piece }: { piece: Furnishing }) {
  const turned = Math.abs(Math.sin(piece.rotY)) > 0.5;
  const w = turned ? piece.depth : piece.width;
  const d = turned ? piece.width : piece.depth;
  const h = piece.height;
  return (
    <group position={[piece.x, 0, piece.z]} rotation={[0, piece.rotY, 0]}>
      {piece.custom === "kitchen" ? (
        <>
          <Box at={[0, 0.43, -0.03]} size={[w, 0.86, d - 0.06]} color="#a8744a" />
          <Box at={[0, 0.89, 0]} size={[w, 0.06, d]} color="#f1e7d6" />
          <Box at={[-w / 4, 0.93, 0]} size={[0.5, 0.02, 0.42]} color="#8d99a6" />
          <Box at={[w / 4, 1.07, -0.05]} size={[0.26, 0.3, 0.3]} color="#2b2b2b" />
          {[-w / 3, 0, w / 3].map((x) => (
            <Box key={x} at={[x, 0.62, d / 2 - 0.04]} size={[0.22, 0.05, 0.03]} color="#f1e7d6" />
          ))}
        </>
      ) : piece.custom === "vending" ? (
        <>
          <Box at={[0, h / 2, -0.02]} size={[w, h, d - 0.04]} color="#b83a3a" />
          <Box at={[-0.11, 1.15, d / 2 - 0.03]} size={[0.55, 1.2, 0.02]} color="#1f2937" />
          {[0.75, 1.05, 1.35, 1.6].map((y) =>
            [-0.27, -0.11, 0.05].map((x) => (
              <Box key={`${x}-${y}`} at={[x, y, d / 2 - 0.015]} size={[0.1, 0.15, 0.02]} color={x < -0.2 ? "#fbbf24" : x > 0 ? "#38bdf8" : "#4ade80"} />
            )),
          )}
          <Box at={[0.31, 1.15, d / 2 - 0.02]} size={[0.14, 0.4, 0.02]} color="#e5e7eb" />
          <Box at={[-0.11, 0.3, d / 2 - 0.02]} size={[0.55, 0.18, 0.02]} color="#111827" />
        </>
      ) : piece.custom === "table" ? (
        <>
          <Box at={[0, h - 0.03, 0]} size={[w, 0.06, d]} color="#c9a06a" />
          {/* A long table stands on two legs. */}
          {(w > 1.5 ? [-w / 3, w / 3] : [0]).map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <Box at={[0, (h - 0.06) / 2, 0]} size={[0.12, h - 0.06, 0.12]} color="#4b4038" />
              <Box at={[0, 0.02, 0]} size={[0.5, 0.04, 0.5]} color="#4b4038" />
            </group>
          ))}
        </>
      ) : piece.custom === "mailbox" ? (
        // A wall cabinet of pigeonholes, on a plinth.
        <>
          <Box at={[0, h / 2, -0.01]} size={[w, h, d - 0.02]} color="#8a5a38" />
          {[0.45, 0.78, 1.11].map((y) =>
            [-0.22, 0.22].map((x) => (
              <group key={`${x}-${y}`}>
                <Box at={[x, y, d / 2 - 0.01]} size={[0.38, 0.26, 0.012]} color="#d8c3a4" />
                <Box at={[x, y + 0.04, d / 2]} size={[0.24, 0.03, 0.006]} color="#2a2118" />
              </group>
            )),
          )}
        </>
      ) : null}
    </group>
  );
}

export function Furniture() {
  const deskView = useQgStore((state) => state.cameraMode === "desk");
  return (
    <group>
      {FURNITURE.map((piece) => {
        // Seated at the desk, the camera is where Léo's chair stands.
        if (deskView && piece.id === "leo-chair") return null;
        if (piece.custom) return <Custom key={piece.id} piece={piece} />;
        const turned = Math.abs(Math.sin(piece.rotY)) > 0.5;
        const size = piece.kind === "rug" || piece.kind === "seat" || piece.kind === "coffee-table"
          ? { width: turned ? piece.depth : piece.width }
          : { height: piece.height };
        return (
          <Fitted
            key={piece.id}
            url={`/models/furniture/${piece.model}.glb`}
            {...size}
            position={[piece.x, piece.y, piece.z]}
            rotationY={piece.rotY}
            tint={piece.tint}
          />
        );
      })}

      <mesh position={[SPEAK_SLOT.x, 0.035, SPEAK_SLOT.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.72, 0.86, 32]} />
        <meshStandardMaterial color="#dcc98f" emissive="#d6b25e" emissiveIntensity={0.08} />
      </mesh>
      <spotLight position={[SPEAK_SLOT.x, 2.8, SPEAK_SLOT.z + 0.25]} angle={0.42} penumbra={0.9} intensity={2} distance={6} color="#ffe7b0" />

      {/* Windows and whiteboard of the north wall, flattened with it in the cutaway. */}
      <WallMounted position={[0, 1.45, -5.22]} halfWidth={2.5} top={0.75} squash>
        <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[-1.7, -0.75, 0]} />
        <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[1.7, -0.75, 0]} />
        <mesh position={[0, 0.1, -0.06]}>
          <planeGeometry args={[4.6, 1.35]} />
          <meshBasicMaterial color="#8dbbe6" />
        </mesh>
      </WallMounted>
      <pointLight position={[0, 1.8, -4.5]} intensity={1.6} distance={7} color="#d7ecff" />

      <WallMounted position={[-3.8, 1.45, -5.22]} halfWidth={0.9} top={0.525}>
        <mesh>
          <boxGeometry args={[1.8, 1.05, 0.06]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </WallMounted>
    </group>
  );
}
