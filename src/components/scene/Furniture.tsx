"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { DESKS, STATIC_PROPS } from "@/lib/office-plan";

function Fitted({
  url,
  height,
  position,
  rotationY = 0,
}: {
  url: string;
  height: number;
  position: [number, number, number];
  rotationY?: number;
}) {
  const { scene } = useGLTF(url);
  const object = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = height / Math.max(size.y, 0.001);
    cloned.scale.setScalar(scale);
    cloned.position.y = -box.min.y * scale;
    return cloned;
  }, [height, scene]);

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
          <Fitted url="/models/furniture/desk.glb" height={0.76} position={[desk.x, 0, desk.z]} rotationY={desk.rotY} />
          <Fitted
            url="/models/furniture/chairdesk.glb"
            height={0.92}
            position={[desk.seatX, 0, desk.seatZ]}
            rotationY={desk.rotY + Math.PI}
          />
        </group>
      ))}
      {DESKS.map((desk) => (
        <group key={desk.id}>
          <Fitted
            url="/models/furniture/computerscreen.glb"
            height={0.38}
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

      <Fitted url="/models/furniture/desk.glb" height={0.78} position={[0, 0, -1.5]} />
      <Fitted url="/models/furniture/chairdesk.glb" height={0.95} position={[0, 0, -2.15]} rotationY={Math.PI} />
      <Fitted url="/models/furniture/laptop.glb" height={0.22} position={[0.35, 0.78, -1.35]} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.15} position={[6.1, 0, -3.9]} />
      <Fitted url="/models/furniture/bookcaseopen.glb" height={1.7} position={[-5.4, 0, -4.6]} />
      <Fitted url="/models/furniture/lamproundfloor.glb" height={1.5} position={[5.2, 0, -1.2]} />
      {[-2.4, -0.8, 0.8, 2.4].map((x) => (
        <Fitted key={x} url="/models/furniture/kaykit-chair.glb" height={0.85} position={[x, 0, 7.3]} rotationY={Math.PI} />
      ))}
      <Fitted url="/models/furniture/plantsmall1.glb" height={0.7} position={[-10.7, 0, -18.9]} />
      <Fitted url="/models/furniture/pottedplant.glb" height={1.05} position={[16.1, 0, 19.1]} />
      <Fitted url="/models/furniture/loungechair.glb" height={0.8} position={[-6.2, 0, 2.4]} rotationY={0.6} />

      {STATIC_PROPS.filter((prop) => prop.kind === "mailbox" || prop.kind === "board").map((prop) => (
        <mesh
          key={prop.id}
          position={[(prop.minX + prop.maxX) / 2, prop.height / 2, (prop.minZ + prop.maxZ) / 2]}
          castShadow
        >
          <boxGeometry args={[prop.maxX - prop.minX, prop.height, prop.maxZ - prop.minZ]} />
          <meshStandardMaterial color={prop.color} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}
