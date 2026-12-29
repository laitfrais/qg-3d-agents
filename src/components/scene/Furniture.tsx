"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { DESKS, LEO_DESK, WAIT_SLOTS } from "@/lib/office-plan";

function deskTint(id: string, zoneId: string): string | undefined {
  if (zoneId === "vilaoui") return "#312e81";
  if (zoneId === "recube") return "#5b21b6";
  if (zoneId === "palajava" || id.startsWith("bedrock-pb")) return "#9a3412";
  if (id.startsWith("bedrock-ng")) return "#3730a3";
  return undefined;
}

function chairTint(id: string, zoneId: string): string | undefined {
  if (zoneId === "vilaoui") return "#818cf8";
  if (zoneId === "recube") return "#7c3aed";
  if (zoneId === "palajava" || id.startsWith("bedrock-pb")) return "#ff5c00";
  if (id.startsWith("bedrock-ng")) return "#6864ff";
  return undefined;
}

function Fitted({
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
    return cloned;
  }, [height, scene, tint, width]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <primitive object={object} />
    </group>
  );
}

export function Furniture() {
  return (
    <group>
      {DESKS.map((desk) => (
        <group key={`seat-${desk.id}`}>
          <Fitted url="/models/furniture/desk.glb" height={0.76} position={[desk.x, 0, desk.z]} rotationY={desk.rotY} tint={deskTint(desk.id, desk.zoneId)} />
          <Fitted
            url="/models/furniture/chairdesk.glb"
            height={0.98}
            position={[desk.seatX, 0, desk.seatZ]}
            rotationY={desk.rotY + Math.PI}
            tint={chairTint(desk.id, desk.zoneId)}
          />
        </group>
      ))}
      {DESKS.map((desk) => (
        <group key={desk.id}>
          <Fitted
            url="/models/furniture/computerscreen.glb"
            height={0.42}
            position={[desk.x, 0.76, desk.z]}
            rotationY={desk.rotY}
          />
          <Fitted
            url="/models/furniture/computerkeyboard.glb"
            height={0.04}
            position={[desk.x, 0.76, desk.z + (desk.rotY === 0 ? 0.18 : -0.18)]}
            rotationY={desk.rotY}
          />
        </group>
      ))}

      <Fitted url="/models/furniture/desk.glb" height={0.8} position={[LEO_DESK.x, 0, LEO_DESK.z]} rotationY={LEO_DESK.rotY} tint="#7a4e2a" />
      <Fitted url="/models/furniture/chairdesk.glb" height={1.12} position={[0, 0, -2.62]} rotationY={0} tint="#3f2a1d" />
      <Fitted url="/models/furniture/computerscreen.glb" height={0.46} position={[-0.55, 0.8, -1.72]} />
      <Fitted url="/models/furniture/computerscreen.glb" height={0.46} position={[0.15, 0.8, -1.72]} />
      <Fitted url="/models/furniture/computerkeyboard.glb" height={0.045} position={[-0.15, 0.8, -1.48]} />
      <Fitted url="/models/furniture/laptop.glb" height={0.24} position={[0.72, 0.8, -1.55]} />
      <Fitted url="/models/furniture/lampsquaretable.glb" height={0.42} position={[-0.95, 0.8, -2.05]} />

      <Fitted url="/models/furniture/rugrectangle.glb" width={3.4} position={[0, 0.015, -1.7]} tint="#8a6236" />
      <Fitted url="/models/furniture/ruground.glb" width={1.7} position={[0, 0.02, -0.45]} tint="#d6b25e" />
      <mesh position={[0, 0.03, -0.45]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.72, 0.86, 32]} />
        <meshStandardMaterial color="#f8e7b0" emissive="#d6b25e" emissiveIntensity={0.35} />
      </mesh>
      <spotLight position={[0, 2.8, -0.2]} angle={0.42} penumbra={0.5} intensity={18} distance={6} color="#ffe7b0" />

      <Fitted url="/models/furniture/loungesofalong.glb" width={2.1} position={[-3.85, 0, 0.45]} rotationY={Math.PI / 2} tint="#6d4c35" />
      <Fitted url="/models/furniture/tablecoffee.glb" width={0.9} position={[-2.55, 0, 0.45]} />
      <Fitted url="/models/furniture/loungechair.glb" height={0.86} position={[-2.55, 0, 1.35]} rotationY={Math.PI} />
      <Fitted url="/models/furniture/bookcaseclosed.glb" height={1.9} position={[-4.85, 0, -3.15]} rotationY={Math.PI / 2} />
      <Fitted url="/models/furniture/bookcaseopen.glb" height={1.75} position={[4.85, 0, -3.2]} rotationY={-Math.PI / 2} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.25} position={[4.55, 0, -3.55]} />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.7} position={[-4.5, 0, 1.7]} />
      <Fitted url="/models/furniture/lampsquarefloor.glb" height={1.55} position={[-3.3, 0, -3.3]} />
      <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[-1.7, 0.7, -4.05]} />
      <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[1.7, 0.7, -4.05]} />
      <mesh position={[0, 1.55, -4.12]}>
        <planeGeometry args={[4.6, 1.35]} />
        <meshBasicMaterial color="#9fd0ff" />
      </mesh>
      <pointLight position={[0, 1.8, -3.4]} intensity={10} distance={7} color="#d7ecff" />

      <mesh position={[-3.8, 1.45, -4.02]}>
        <boxGeometry args={[1.8, 1.05, 0.06]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>

      {WAIT_SLOTS.slice(0, 4).map((slot) => (
        <Fitted
          key={slot.id}
          url="/models/furniture/kaykit-chair.glb"
          height={0.9}
          position={[slot.x, 0, slot.z]}
          rotationY={Math.PI}
          tint="#5c4636"
        />
      ))}

      <Fitted url="/models/furniture/rugrectangle.glb" width={2.4} position={[-17.4, 0.015, -14.2]} tint="#818cf8" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.4} position={[0, 0.015, 15.6]} tint="#7c3aed" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.2} position={[17.6, 0.015, -0.2]} tint="#ff5c00" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.0} position={[13.4, 0.015, -15.2]} tint="#ff5c00" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.0} position={[21.6, 0.015, -15.2]} tint="#6864ff" />
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.7} position={[-10.7, 0, -18.9]} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.05} position={[16.1, 0, 19.1]} tint="#7c3aed" />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.65} position={[-24.8, 0, -18.8]} tint="#818cf8" />

      <mesh position={[-24.4, 0.6, 8.6]} castShadow>
        <boxGeometry args={[0.7, 1.2, 0.6]} />
        <meshStandardMaterial color="#c45c26" roughness={0.7} />
      </mesh>
      <mesh position={[24.4, 0.6, 8.6]} castShadow>
        <boxGeometry args={[0.7, 1.2, 0.6]} />
        <meshStandardMaterial color="#c45c26" roughness={0.7} />
      </mesh>
    </group>
  );
}
