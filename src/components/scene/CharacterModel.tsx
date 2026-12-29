"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { STRIDE } from "@/lib/office-sim";
import type { AvatarLook } from "@/lib/types";

type Pose = "idle" | "walk" | "sit" | "talk" | "type";

function clipName(actions: Record<string, THREE.AnimationAction>, wanted: string) {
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

/** From standing hips down to the chair seat, in metres. */
const SIT_DROP = 0.36;

const from = new THREE.Vector3();
const to = new THREE.Vector3();
const wanted = new THREE.Vector3();
const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const parentWorld = new THREE.Quaternion();

/** Turns `bone` so that the segment toward `child` points along `direction` (world). */
function aim(bone: THREE.Object3D, child: THREE.Object3D, direction: THREE.Vector3) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(from);
  child.getWorldPosition(to).sub(from).normalize();
  turn.setFromUnitVectors(to, direction);
  bone.getWorldQuaternion(world).premultiply(turn);
  bone.parent!.getWorldQuaternion(parentWorld).invert();
  bone.quaternion.copy(parentWorld.multiply(world));
}

/*
 * Thighs forward, shins down. The feet of these rigs hang from the root (IK
 * targets), so they are moved to the end of the shins. Names have no dot:
 * GLTFLoader strips it.
 */
function bendLegs(holder: THREE.Object3D, model: THREE.Object3D, saved: Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>) {
  holder.getWorldQuaternion(world);
  const forward = new THREE.Vector3(0, -0.08, 1).normalize().applyQuaternion(world);
  for (const side of ["L", "R"]) {
    const upper = model.getObjectByName(`UpperLeg${side}`);
    const lower = model.getObjectByName(`LowerLeg${side}`);
    const foot = model.getObjectByName(`Foot${side}`);
    if (!upper || !lower || !foot?.parent) continue;
    // The shin bone has no child: remember where the ankle sits on it, once, before bending.
    let ankle = lower.userData.ankle as THREE.Object3D | undefined;
    if (!ankle) {
      lower.updateWorldMatrix(true, false);
      foot.updateWorldMatrix(true, false);
      ankle = new THREE.Object3D();
      ankle.position.copy(lower.worldToLocal(foot.getWorldPosition(to)));
      lower.add(ankle);
      lower.userData.ankle = ankle;
    }
    for (const bone of [upper, lower, foot]) {
      if (!saved.has(bone)) saved.set(bone, [bone.position.clone(), bone.quaternion.clone()]);
    }
    aim(upper, lower, forward);
    aim(lower, ankle, wanted.set(0, -1, 0));
    ankle.updateWorldMatrix(true, false);
    ankle.getWorldPosition(to);
    foot.parent.updateWorldMatrix(true, false);
    foot.position.copy(foot.parent.worldToLocal(to));
  }
}

export function CharacterModel({
  url,
  look,
  pose,
  walked,
}: {
  url: string;
  look: AvatarLook;
  pose: Pose;
  /** Metres walked so far: the walk clip follows it, so the feet do not slide. */
  walked?: () => number;
}) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(url);
  // Keyed by content: a data refresh sends an equal `look` in a new object.
  const lookKey = JSON.stringify(look);
  const model = useMemo(() => {
    const cloned = cloneSkinned(scene) as THREE.Group;
    tint(cloned, JSON.parse(lookKey) as AvatarLook);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const measured = size.y > 0.8 && size.y < 3.2 ? size.y : 1.82;
    const scale = 1.84 / measured;
    cloned.scale.setScalar(scale);
    cloned.position.y = 0;
    return cloned;
  }, [lookKey, scene]);
  // One mixer per clone: its bindings point at that clone's bones.
  const { mixer, actions } = useMemo(() => {
    const mixer = new THREE.AnimationMixer(model);
    const actions = Object.fromEntries(animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
    return { mixer, actions };
  }, [animations, model]);

  useEffect(() => {
    const wanted = pose === "walk" ? "Walk" : pose === "talk" ? "Wave" : pose === "type" ? "Interact" : "Idle";
    const name = clipName(actions, wanted) ?? clipName(actions, "Idle");
    const action = name ? actions[name] : null;
    action?.reset().fadeIn(0.18).play();
    return () => {
      action?.fadeOut(0.18);
    };
  }, [actions, pose]);

  const body = useRef<THREE.Group>(null);
  /** Leg bones as the mixer left them, before the sitting bend. */
  const animated = useRef(new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>());

  useFrame((_, dt) => {
    // The mixer only rewrites values that change, so hand it back its own first.
    for (const [bone, [position, quaternion]] of animated.current) {
      bone.position.copy(position);
      bone.quaternion.copy(quaternion);
    }
    animated.current.clear();
    const walk = clipName(actions, "Walk");
    if (pose === "walk" && walk && walked) {
      const action = mixer.clipAction(actions[walk].getClip());
      action.setEffectiveTimeScale(0);
      action.time = ((walked() / STRIDE) % 1) * action.getClip().duration;
    }
    mixer.update(dt);
    const seated = pose === "sit" || pose === "type";
    // The whole figure eases down onto the seat; the legs are bent below.
    if (body.current) {
      body.current.position.y = THREE.MathUtils.damp(body.current.position.y, seated ? -SIT_DROP : 0, 14, dt);
    }
    if (seated && group.current) bendLegs(group.current, model, animated.current);
  });

  return (
    <group ref={group}>
      <group ref={body}>
        <primitive object={model} />
      </group>
    </group>
  );
}
