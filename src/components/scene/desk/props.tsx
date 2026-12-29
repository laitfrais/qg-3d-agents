"use client";

import { RoundedBox } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { grilleTexture, mugBandTexture, woodTexture } from "./textures";

/*
 * Decorative desk props, modelled in real-world meters. The parent group in
 * LeoDesk scales them and turns them so that +X is the viewer's right and +Z
 * points at the viewer. y = 0 is the desk surface.
 */

export const DESK = { width: 1.86, depth: 0.75, z: -0.015, thickness: 0.052 };

type Vec3 = [number, number, number];

export function profile(points: Array<[number, number]>) {
  return points.map(([r, y]) => new THREE.Vector2(r, y));
}

/** Cylinder stretched between two points, for lamp arms and antennas. */
function Rod({ from, to, radius, color, metalness = 0.6 }: { from: Vec3; to: Vec3; radius: number; color: string; metalness?: number }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    return {
      position: a.clone().add(b).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()),
      length: direction.length(),
    };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[radius, radius, length, 12]} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={metalness} />
    </mesh>
  );
}

export function DeskTable({ floor }: { floor: number }) {
  const wood = useMemo(() => woodTexture(), []);
  const top = useMemo(() => new RoundedBoxGeometry(DESK.width, DESK.thickness, DESK.depth, 4, 0.016), []);
  const legHeight = -floor - DESK.thickness;
  const legY = floor + legHeight / 2;
  return (
    <group position={[0, 0, DESK.z]}>
      <mesh geometry={top} position={[0, -DESK.thickness / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial map={wood ?? undefined} color="#c2aea2" roughness={0.48} envMapIntensity={0.6} />
      </mesh>
      {[-1, 1].map((side) => (
        <RoundedBox
          key={side}
          args={[0.05, legHeight, DESK.depth - 0.1]}
          radius={0.012}
          position={[side * (DESK.width / 2 - 0.09), legY, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#5a341d" roughness={0.6} />
        </RoundedBox>
      ))}
      <RoundedBox args={[DESK.width - 0.23, 0.22, 0.025]} radius={0.008} position={[0, -DESK.thickness - 0.11, -DESK.depth / 2 + 0.09]} castShadow>
        <meshStandardMaterial color="#4a2b18" roughness={0.65} />
      </RoundedBox>
    </group>
  );
}

const LAMP_BASE: Vec3 = [-0.45, 0, -0.26];
const LAMP_FOOT: Vec3 = [0, 0.022, 0];
const LAMP_ELBOW: Vec3 = [-0.04, 0.455, -0.02];
/** Center of the dome, and the way it opens: down towards the pad, so the seat mostly sees its white back. */
const LAMP_HEAD: Vec3 = [0.155, 0.385, 0.02];
const LAMP_OPENING = new THREE.Vector3(0.43, -0.89, 0.15).normalize();
/** Ball joint on top of the dome, where the upper arm ends. */
const NECK_LENGTH = 0.064;
const LAMP_NECK = new THREE.Vector3(...LAMP_HEAD).addScaledVector(LAMP_OPENING, -NECK_LENGTH).toArray() as Vec3;
const LAMP_AIM: Vec3 = [0.12, 0, 0.04];
/** Offset of the two rods of the lower arm, side by side as seen from the seat. */
const TWIN = 0.011;
const ARM_METAL = "#aeb4bc";
const LAMP_DARK = "#26282c";

export function DeskLamp() {
  const target = useMemo(() => new THREE.Object3D(), []);
  const aim = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), LAMP_OPENING), []);
  // Deep round dome: cream outside, softly lit inside.
  const shade = useMemo(
    () => profile([[0.074, -0.034], [0.073, -0.018], [0.067, 0.002], [0.056, 0.019], [0.041, 0.031], [0.023, 0.038], [0.001, 0.04]]),
    [],
  );
  const arms = useMemo(() => {
    const shift = (point: Vec3, offset: number): Vec3 => [point[0] + offset, point[1], point[2]];
    return [
      ...[-TWIN, TWIN].map((offset) => ({ key: `low${offset}`, from: shift(LAMP_FOOT, offset), to: shift(LAMP_ELBOW, offset), radius: 0.0036 })),
      { key: "high", from: LAMP_ELBOW, to: LAMP_NECK, radius: 0.0048 },
    ];
  }, []);
  return (
    <group position={LAMP_BASE}>
      <mesh position={[0, 0.011, 0]} castShadow receiveShadow>
        <latheGeometry args={[profile([[0.001, -0.011], [0.064, -0.011], [0.066, -0.004], [0.056, 0.007], [0.02, 0.012], [0.001, 0.012]]), 32]} />
        <meshStandardMaterial color={LAMP_DARK} roughness={0.35} metalness={0.55} />
      </mesh>
      {arms.map((arm) => (
        <Rod key={arm.key} from={arm.from} to={arm.to} radius={arm.radius} color={ARM_METAL} metalness={0.8} />
      ))}
      {/* Hinges: dark discs facing the seat, each with a small metal screw. */}
      {[LAMP_FOOT, LAMP_ELBOW, LAMP_NECK].map((joint) => (
        <group key={joint[1]} position={joint} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.019, 0.019, 0.022, 24]} />
            <meshStandardMaterial color={LAMP_DARK} roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.012, 0]}>
            <cylinderGeometry args={[0.005, 0.005, 0.003, 16]} />
            <meshStandardMaterial color={ARM_METAL} roughness={0.3} metalness={0.8} />
          </mesh>
        </group>
      ))}
      <group position={LAMP_HEAD} quaternion={aim}>
        {/* Collar joining the neck hinge to the top of the dome. */}
        <mesh position={[0, 0.047, 0]}>
          <cylinderGeometry args={[0.013, 0.024, 0.018, 24]} />
          <meshStandardMaterial color={LAMP_DARK} roughness={0.45} metalness={0.4} />
        </mesh>
        <mesh>
          <latheGeometry args={[shade, 48]} />
          <meshStandardMaterial color="#b4aea2" roughness={0.5} metalness={0.05} envMapIntensity={0.3} />
        </mesh>
        <mesh scale={0.965}>
          <latheGeometry args={[shade, 48]} />
          <meshStandardMaterial color="#8a6a3c" emissive="#ffae4a" emissiveIntensity={0.22} side={THREE.BackSide} />
        </mesh>
        <mesh position={[0, -0.034, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.074, 0.0026, 8, 56]} />
          <meshStandardMaterial color="#e8b670" emissive="#ff9a3c" emissiveIntensity={0.12} roughness={0.4} />
        </mesh>
      </group>
      <primitive object={target} position={LAMP_AIM} />
      {/* Sits just past the rim so the shade itself does not block the light. */}
      <spotLight
        position={[LAMP_HEAD[0] + 0.025, LAMP_HEAD[1] - 0.05, LAMP_HEAD[2] + 0.012]}
        target={target}
        angle={1.05}
        penumbra={1}
        intensity={2.6}
        distance={3.2}
        decay={1.6}
        color="#ffbd7a"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={0.05}
        shadow-bias={-0.0003}
        shadow-normalBias={0.008}
        shadow-radius={4}
      />
      {/* Soft spill around the foot of the lamp; world units, hence the short range. */}
      <pointLight position={[LAMP_HEAD[0] + 0.05, 0.2, LAMP_HEAD[2] + 0.09]} intensity={0.18} distance={1.35} color="#ffab63" />
    </group>
  );
}

const ANTENNA_FROM: Vec3 = [-0.1, 0.17, -0.02];
const ANTENNA_TO: Vec3 = [-0.107, 0.212, -0.024];

export function Radio() {
  const grille = useMemo(() => grilleTexture(), []);
  return (
    <group position={[-0.785, 0, -0.035]} rotation={[0, 0.3, 0]}>
      {[-0.095, 0.095].map((x) => (
        <mesh key={x} position={[x, 0.006, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.014, 0.012, 12]} />
          <meshStandardMaterial color="#1f1a15" roughness={0.6} />
        </mesh>
      ))}
      <RoundedBox args={[0.27, 0.16, 0.095]} radius={0.022} smoothness={5} position={[0, 0.092, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#7a4525" roughness={0.38} />
      </RoundedBox>
      <RoundedBox args={[0.245, 0.132, 0.006]} radius={0.0028} position={[0, 0.092, 0.048]}>
        <meshStandardMaterial color="#e6d8b8" roughness={0.55} metalness={0.1} />
      </RoundedBox>
      <mesh position={[-0.043, 0.092, 0.0515]}>
        <planeGeometry args={[0.135, 0.108]} />
        <meshStandardMaterial map={grille ?? undefined} roughness={0.75} />
      </mesh>
      <mesh position={[0.074, 0.125, 0.0515]}>
        <planeGeometry args={[0.07, 0.026]} />
        <meshStandardMaterial color="#f6c453" emissive="#d9861c" emissiveIntensity={0.45} />
      </mesh>
      <mesh position={[0.083, 0.125, 0.052]}>
        <planeGeometry args={[0.003, 0.024]} />
        <meshBasicMaterial color="#8c1d18" />
      </mesh>
      {[0.056, 0.094].map((x) => (
        <group key={x} position={[x, 0.066, 0.058]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.015, 0.017, 0.016, 24]} />
            <meshStandardMaterial color="#3a2a1d" roughness={0.3} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.0085, 0]}>
            <cylinderGeometry args={[0.009, 0.009, 0.002, 20]} />
            <meshStandardMaterial color="#d4b26a" roughness={0.3} metalness={0.8} />
          </mesh>
        </group>
      ))}
      <Rod from={ANTENNA_FROM} to={ANTENNA_TO} radius={0.0028} color="#c9ccd1" metalness={0.85} />
      <mesh position={ANTENNA_TO}>
        <sphereGeometry args={[0.0048, 12, 8]} />
        <meshStandardMaterial color="#c9ccd1" roughness={0.3} metalness={0.85} />
      </mesh>
    </group>
  );
}

export function Mug() {
  const band = useMemo(() => mugBandTexture(), []);
  const body = useMemo(
    () =>
      profile([
        [0.001, 0], [0.038, 0], [0.042, 0.005], [0.043, 0.092], [0.0415, 0.096], [0.039, 0.095], [0.0375, 0.09], [0.037, 0.012], [0.001, 0.01],
      ]),
    [],
  );
  return (
    <group position={[0.45, 0, 0.255]} rotation={[0, -0.32, 0]}>
      <mesh castShadow receiveShadow>
        <latheGeometry args={[body, 40]} />
        <meshStandardMaterial color="#f5efe2" roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.047, 0]}>
        <cylinderGeometry args={[0.0434, 0.0432, 0.056, 40, 1, true, Math.PI]} />
        <meshStandardMaterial map={band ?? undefined} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.082, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.0372, 32]} />
        <meshStandardMaterial color="#3a1e0e" roughness={0.18} />
      </mesh>
      <mesh position={[0.042, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
        <torusGeometry args={[0.027, 0.0068, 12, 28, Math.PI]} />
        <meshStandardMaterial color="#f5efe2" roughness={0.28} />
      </mesh>
    </group>
  );
}

type Leaf = { yaw: number; lean: number; length: number; color: string };

const LEAVES: Leaf[] = Array.from({ length: 16 }, (_, i) => ({
  yaw: i * 2.4,
  lean: 0.2 + (i % 4) * 0.2,
  length: 0.21 - (i % 4) * 0.022 + (i % 3) * 0.008,
  color: ["#2f7d3b", "#46964a", "#5cab55"][i % 3],
}));

/** A pointed blade that arches outwards. */
function leafGeometry(length: number, lean: number) {
  const geometry = new THREE.PlaneGeometry(1, 1, 4, 10);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const u = position.getX(i);
    const t = position.getY(i) + 0.5;
    const width = 0.052 * Math.pow(Math.sin(Math.PI * Math.min(0.97, t * 0.82 + 0.08)), 0.9) * (1 - t * t * 0.5);
    const reach = Math.sin(lean) * length * t + length * 0.32 * t * t;
    const rise = Math.cos(lean) * length * t - length * 0.22 * t * t;
    position.setXYZ(i, u * width, rise, reach + Math.abs(u) * width * -0.35);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function Plant() {
  const leaves = useMemo(() => LEAVES.map((leaf) => ({ ...leaf, geometry: leafGeometry(leaf.length, leaf.lean) })), []);
  return (
    <group position={[-0.755, 0, -0.27]} scale={1.18}>
      <mesh castShadow receiveShadow>
        <latheGeometry args={[profile([[0.001, 0], [0.046, 0], [0.052, 0.008], [0.068, 0.108], [0.07, 0.116], [0.064, 0.118], [0.059, 0.104], [0.001, 0.1]]), 36]} />
        <meshStandardMaterial color="#efe8da" roughness={0.32} />
      </mesh>
      <mesh position={[0, 0.104, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.06, 24]} />
        <meshStandardMaterial color="#35231a" roughness={1} />
      </mesh>
      {leaves.map((leaf) => (
        <mesh key={leaf.yaw} geometry={leaf.geometry} position={[0, 0.103, 0]} rotation={[0, leaf.yaw, 0]} castShadow>
          <meshStandardMaterial color={leaf.color} roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

const KEY_UNIT = 0.0282;
const ROWS: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
  [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
  [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.75],
  [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
];

function keyLayout() {
  const keys: Array<{ x: number; z: number; w: number; color: string }> = [];
  ROWS.forEach((row, r) => {
    let cursor = -7.5;
    row.forEach((w, i) => {
      const edge = i === 0 || i === row.length - 1;
      let color = "#efe6d2";
      if (edge) color = "#2f7f86";
      if (r === 4 && !edge) color = w > 2 ? "#efe6d2" : "#e8a33d";
      if ((r === 0 && i === 0) || (r === 2 && edge && i > 0)) color = "#d9533b";
      keys.push({ x: (cursor + w / 2) * KEY_UNIT, z: (r - 2) * KEY_UNIT, w: w * KEY_UNIT - 0.0035, color });
      cursor += w;
    });
  });
  return keys;
}

export function Keyboard() {
  const keys = useMemo(() => keyLayout(), []);
  const cap = useMemo(() => new RoundedBoxGeometry(1, 0.013, KEY_UNIT - 0.0035, 2, 0.004), []);
  const mesh = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    keys.forEach((key, i) => {
      dummy.position.set(key.x, 0.03, key.z);
      dummy.scale.set(key.w, 1, 1);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      target.setColorAt(i, color.set(key.color));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [keys]);

  return (
    <group position={[0.62, 0, 0.045]} rotation={[0, -0.12, 0]}>
      <RoundedBox args={[0.44, 0.026, 0.158]} radius={0.009} position={[0, 0.013, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#2b2e35" roughness={0.45} metalness={0.3} />
      </RoundedBox>
      <instancedMesh ref={mesh} args={[cap, undefined, keys.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.55} />
      </instancedMesh>
    </group>
  );
}
