"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { DESKS, WAIT_SLOTS } from "@/lib/office-plan";
import { useQgStore } from "@/lib/store";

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

function LeoChair() {
  const deskView = useQgStore((state) => state.cameraMode === "desk");
  if (deskView) return null;
  return <Fitted url="/models/furniture/chairdesk.glb" height={1.12} position={[0, 0, -2.72]} rotationY={0} tint="#3f2a1d" />;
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

      <LeoChair />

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
      <Fitted url="/models/furniture/bookcaseclosed.glb" height={1.9} position={[-4.75, 0, -3.9]} rotationY={Math.PI / 2} />
      <Fitted url="/models/furniture/bookcaseopen.glb" height={1.75} position={[4.75, 0, -3.9]} rotationY={-Math.PI / 2} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.25} position={[4.45, 0, -4.7]} />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.7} position={[-4.5, 0, 1.55]} />
      <Fitted url="/models/furniture/lampsquarefloor.glb" height={1.55} position={[-3.3, 0, -4.4]} />
      <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[-1.7, 0.7, -5.22]} />
      <Fitted url="/models/furniture/wallwindow.glb" height={1.5} position={[1.7, 0.7, -5.22]} />
      <mesh position={[0, 1.55, -5.28]}>
        <planeGeometry args={[4.6, 1.35]} />
        <meshBasicMaterial color="#9fd0ff" />
      </mesh>
      <pointLight position={[0, 1.8, -4.5]} intensity={10} distance={7} color="#d7ecff" />

      <mesh position={[-3.8, 1.45, -5.22]}>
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

      <Fitted url="/models/furniture/rugrectangle.glb" width={2.2} position={[-9.0, 0.015, -9.6]} tint="#818cf8" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.4} position={[0, 0.015, 7.6]} tint="#7c3aed" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.0} position={[8.8, 0.015, -1.3]} tint="#ff5c00" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={1.6} position={[7.2, 0.015, -9.6]} tint="#ff5c00" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={1.6} position={[10.7, 0.015, -9.6]} tint="#6864ff" />
      <Fitted url="/models/furniture/rugrectangle.glb" width={2.0} position={[-8.8, 0.015, -1.2]} tint="#94a3b8" />
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.7} position={[-11.7, 0, -11.6]} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.05} position={[8.1, 0, 9.8]} tint="#7c3aed" />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.65} position={[-11.8, 0, -8.0]} tint="#818cf8" />
      <Fitted url="/models/furniture/bookcaseopen.glb" height={1.65} position={[-11.9, 0, -8.9]} rotationY={Math.PI / 2} tint="#312e81" />
      <Fitted url="/models/furniture/bookcaseclosed.glb" height={1.7} position={[11.9, 0, -8.6]} rotationY={-Math.PI / 2} />
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.7} position={[11.7, 0, -11.6]} tint="#ff5c00" />
      <Fitted url="/models/furniture/bookcaseclosed.glb" height={1.7} position={[-11.9, 0, -3.9]} rotationY={Math.PI / 2} />
      <Fitted url="/models/furniture/loungesofa.glb" width={1.6} position={[-8.8, 0, 1.5]} rotationY={Math.PI} />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.65} position={[-11.7, 0, 1.8]} />
      <Fitted url="/models/furniture/bookcaseopen.glb" height={1.65} position={[11.9, 0, -3.9]} rotationY={-Math.PI / 2} tint="#9a3412" />
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.7} position={[11.7, 0, 1.6]} tint="#ff5c00" />
      <Fitted url="/models/furniture/bookcaseclosed.glb" height={1.7} position={[-8.5, 0, 9.1]} rotationY={Math.PI} tint="#5b21b6" />
      <Fitted url="/models/furniture/loungesofa.glb" width={1.7} position={[0, 0, 6.3]} rotationY={0} tint="#5b21b6" />
      <Fitted url="/models/furniture/tablecoffee.glb" width={0.8} position={[0, 0, 7.3]} />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.65} position={[-7.6, 0, 9.6]} tint="#7c3aed" />
      <Fitted url="/models/furniture/lamproundfloor.glb" height={1.45} position={[7.6, 0, 6.2]} />
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.65} position={[-4.2, 0, 3.7]} />
      <Fitted url="/models/furniture/plantsmall2.glb" height={0.65} position={[4.2, 0, 3.7]} />

      <mesh position={[-11.9, 1.45, -9.7]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[1.5, 0.9, 0.05]} />
        <meshStandardMaterial color="#1e1b4b" />
      </mesh>
      <mesh position={[11.9, 1.45, -9.7]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[1.5, 0.9, 0.05]} />
        <meshStandardMaterial color="#3f2414" />
      </mesh>
      <mesh position={[-8.8, 1.45, -5.22]}>
        <boxGeometry args={[1.6, 0.9, 0.05]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
      <mesh position={[8.8, 1.45, -5.22]}>
        <boxGeometry args={[1.6, 0.9, 0.05]} />
        <meshStandardMaterial color="#3f2414" />
      </mesh>

      <mesh position={[-10.4, 0.6, 3.85]} castShadow>
        <boxGeometry args={[0.7, 1.2, 0.6]} />
        <meshStandardMaterial color="#c45c26" roughness={0.7} />
      </mesh>
      <mesh position={[10.4, 0.6, 3.85]} castShadow>
        <boxGeometry args={[0.7, 1.2, 0.6]} />
        <meshStandardMaterial color="#c45c26" roughness={0.7} />
      </mesh>
    </group>
  );
}
