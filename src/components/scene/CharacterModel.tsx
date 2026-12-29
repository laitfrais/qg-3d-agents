"use client";

import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { AvatarLook } from "@/lib/types";

type Pose = "idle" | "walk" | "sit" | "talk" | "type";

function clipName(actions: Record<string, THREE.AnimationAction | null>, wanted: string) {
  if (actions[wanted]) return wanted;
  const prefixed = `CharacterArmature|${wanted}`;
  if (actions[prefixed]) return prefixed;
  return Object.keys(actions).find((name) => name.endsWith(wanted)) ?? null;
}

function tint(root: THREE.Object3D, look: AvatarLook) {
  const colors: Record<string, string> = {
    Skin: look.skin,
    Skin_Darker: look.skin,
    Hair: look.hair,
    Hair_Brown: look.hair,
    Hair_Blond: look.hair,
    Eyebrows: look.hair,
    Moustache: look.hair,
    Suit: look.jacket ?? look.shirt,
    Tie: look.tie ?? "#7a1f2b",
    White: look.inner ?? "#f4f1ea",
    Black: look.pants,
    Brown: look.jacket ?? look.shirt,
    Brown2: look.pants,
    Brown_02: look.pants,
    DarkBrown: look.hair,
    LightBrown: look.shirt,
    Red: look.accent,
    Red_Dark: look.jacket ?? look.shirt,
    LightBlue: look.shirt,
    Purple: look.jacket ?? look.shirt,
    Orange: look.shirt,
    Grey: look.inner ?? look.shirt,
    LimeGreen: look.inner ?? look.shirt,
    Gold: look.accent,
    Worker_Vest: look.jacket ?? look.shirt,
    Worker_Yellow: look.accent,
  };
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = materials.map((material) => {
      const cloned = material.clone();
      const color = colors[material.name];
      if (color && "color" in cloned) (cloned as THREE.MeshStandardMaterial).color.set(color);
      return cloned;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
}

export function CharacterModel({
  url,
  look,
  pose,
}: {
  url: string;
  look: AvatarLook;
  pose: Pose;
}) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(url);
  const model = useMemo(() => {
    const cloned = cloneSkinned(scene) as THREE.Group;
    tint(cloned, look);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const measured = size.y > 0.8 && size.y < 3.2 ? size.y : 1.82;
    const scale = 1.84 / measured;
    cloned.scale.setScalar(scale);
    cloned.position.y = 0;
    return cloned;
  }, [look, scene]);
  const { actions } = useAnimations(animations, group);

  useEffect(() => {
    const wanted = pose === "walk" ? "Walk" : pose === "talk" ? "Wave" : pose === "type" ? "Interact" : "Idle";
    const name = clipName(actions, wanted) ?? clipName(actions, "Idle");
    const action = name ? actions[name] : null;
    action?.reset().fadeIn(0.18).play();
    return () => {
      action?.fadeOut(0.12);
    };
  }, [actions, pose]);

  useFrame(() => {
    if (pose !== "sit" && pose !== "type") return;
    const left = model.getObjectByName("UpperLeg.L");
    const right = model.getObjectByName("UpperLeg.R");
    const lowerL = model.getObjectByName("LowerLeg.L");
    const lowerR = model.getObjectByName("LowerLeg.R");
    if (left) left.rotation.x = -1.15;
    if (right) right.rotation.x = -1.15;
    if (lowerL) lowerL.rotation.x = 1.25;
    if (lowerR) lowerR.rotation.x = 1.25;
  });

  return (
    <group ref={group}>
      <primitive object={model} />
    </group>
  );
}
