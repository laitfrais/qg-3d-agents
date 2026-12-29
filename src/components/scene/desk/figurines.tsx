"use client";

/*
 * Léo's desk figurines, as small voxel / low-poly decorations. Same frame as
 * the other desk props: real meters, y = 0 on the wood, +Z towards the viewer.
 * They carry no pointer handler, so they never take a click from a prop.
 */

import { useMemo } from "react";
import * as THREE from "three";
import { InstancedBoxes, type BoxInstance } from "../InstancedBoxes";
import { canvasTexture } from "./textures";

type Vec3 = [number, number, number];
/** x, y (bottom), z (center), width, height, depth, color: all in voxels. */
type Voxel = [number, number, number, number, number, number, string];

const RED = "#a81f1c";
const DARK_RED = "#7d1614";
const WHITE = "#d8d2c6";
const BLACK = "#17130f";
const HORN = "#8f8a82";
const PINK = "#e8939c";
const PINK_DARK = "#c96a77";
const YELLOW = "#e0a82a";

function Voxels({ unit, voxels }: { unit: number; voxels: Voxel[] }) {
  const items = useMemo<BoxInstance[]>(
    () =>
      voxels.map(([x, y, z, sx, sy, sz, color]) => ({
        x: x * unit,
        y: (y + sy / 2) * unit,
        z: z * unit,
        sx: sx * unit,
        sy: sy * unit,
        sz: sz * unit,
        color,
      })),
    [unit, voxels],
  );
  return <InstancedBoxes items={items} color="#ffffff" castShadow receiveShadow />;
}

/** Mooshroom: red body with white patches, head turned to the viewer. */
const COW: Voxel[] = [
  // Legs and hooves.
  ...[-2, 2].flatMap((x) => [-2.5, 2].map((z): Voxel => [x, 0, z, 2, 3, 2, RED])),
  ...[-2, 2].map((x): Voxel => [x, 0, 2.15, 2.05, 1, 2.05, WHITE]),
  [0, 3, -0.5, 6, 5, 8, RED],
  [-1.6, 6, -2, 3, 2.1, 3, WHITE],
  [2, 3.6, -0.5, 2.1, 2.5, 2.5, WHITE],
  [0, 5, 5, 5, 5, 3, RED],
  [0, 5, 6.55, 3, 2.2, 0.3, WHITE],
  [-0.7, 6, 6.75, 0.6, 0.6, 0.2, BLACK],
  [0.7, 6, 6.75, 0.6, 0.6, 0.2, BLACK],
  [-1.6, 7.8, 6.55, 1.2, 1, 0.3, BLACK],
  [1.6, 7.8, 6.55, 1.2, 1, 0.3, BLACK],
  [0, 8.2, 6.55, 1.4, 1.85, 0.3, WHITE],
  [-2.9, 9, 5, 0.9, 2.2, 0.9, HORN],
  [2.9, 9, 5, 0.9, 2.2, 0.9, HORN],
];

/** The red pencil holder: an open cube wearing a cow face. */
const PENCIL_CUBE: Voxel[] = [
  [0, 0, 0, 10, 1, 10, DARK_RED],
  [0, 1, 4.25, 10, 8, 1.5, RED],
  [0, 1, -4.25, 10, 8, 1.5, RED],
  [-4.25, 1, 0, 1.5, 8, 7, RED],
  [4.25, 1, 0, 1.5, 8, 7, RED],
  [-3, 5, 5.05, 2, 2, 0.2, BLACK],
  [3, 5, 5.05, 2, 2, 0.2, BLACK],
  [0, 5, 5.05, 2, 4, 0.2, WHITE],
  [-1.5, 7, 5.05, 1, 2, 0.2, WHITE],
  [0, 1, 5.05, 6, 3, 0.2, WHITE],
  [-1.5, 1.8, 5.2, 1.2, 1.2, 0.2, BLACK],
  [1.5, 1.8, 5.2, 1.2, 1.2, 0.2, BLACK],
  [-5.3, 6.5, 0, 0.9, 3.5, 1.6, HORN],
  [5.3, 6.5, 0, 0.9, 3.5, 1.6, HORN],
];

const PIG: Voxel[] = [
  ...[-2.5, 2.5].flatMap((x) => [-4.5, 0].map((z): Voxel => [x, 0, z, 2.6, 3, 2.6, PINK])),
  [0, 3, -2.5, 8, 6, 8, PINK],
  [0, 4, 3, 9, 8, 6, PINK],
  // Eyes: white on the outside, black towards the snout.
  [-3.5, 8.5, 6.05, 1.2, 1.2, 0.2, WHITE],
  [-2.3, 8.5, 6.05, 1.2, 1.2, 0.2, BLACK],
  [2.3, 8.5, 6.05, 1.2, 1.2, 0.2, BLACK],
  [3.5, 8.5, 6.05, 1.2, 1.2, 0.2, WHITE],
  [0, 5, 6.5, 4.4, 3, 1, "#f0a6ad"],
  [-1.2, 6, 7.05, 0.9, 1.1, 0.2, PINK_DARK],
  [1.2, 6, 7.05, 0.9, 1.1, 0.2, PINK_DARK],
];

const FRIES: Voxel[] = [
  [0, 0, 0, 6, 1, 4, DARK_RED],
  [0, 1, 0, 7, 5, 4.4, RED],
  [-3, 6, 0, 1.6, 1.4, 4.4, RED],
  [3, 6, 0, 1.6, 1.4, 4.4, RED],
  [0, 3, 2.3, 3, 1.2, 0.2, YELLOW],
  ...[-2.4, -1.2, 0, 1.2, 2.4].flatMap((x, i): Voxel[] => [
    [x, 6, 0.9, 1, 2.6 + (i % 2) * 1.6, 1, YELLOW],
    [x + 0.3, 6, -0.6, 1, 4 - (i % 3) * 0.9, 1, "#eec04a"],
  ]),
];

function Figure({ at, turn = 0, unit, voxels }: { at: [number, number]; turn?: number; unit: number; voxels: Voxel[] }) {
  return (
    <group position={[at[0], 0, at[1]]} rotation={[0, turn, 0]}>
      <Voxels unit={unit} voxels={voxels} />
    </group>
  );
}

/** A small book standing up: title only. */
function Book() {
  const cover = useMemo(
    () =>
      canvasTexture(336, 480, (ctx, w, h) => {
        ctx.fillStyle = "#cfc8b6";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#c8332b";
        ctx.fillRect(0, 0, w, 60);
        ctx.fillStyle = "#1d2a52";
        ctx.font = "800 66px sans-serif";
        ctx.textAlign = "center";
        ["L'Avenir", "en", "commun"].forEach((line, i) => ctx.fillText(line, w / 2, 170 + i * 92, w - 24));
        ctx.fillStyle = "#c8332b";
        ctx.fillRect(56, h - 44, w - 112, 10);
      }),
    [],
  );
  return (
    <group position={[-0.245, 0, -0.305]} rotation={[0, 0.06, 0]} scale={1.15}>
      <group rotation={[-0.08, 0, 0]}>
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.084, 0.12, 0.018]} />
          <meshStandardMaterial color="#cfc8b8" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.06, 0.0093]}>
          <planeGeometry args={[0.084, 0.12]} />
          <meshStandardMaterial map={cover ?? undefined} color="#c9c6c0" roughness={0.9} envMapIntensity={0.15} />
        </mesh>
      </group>
    </group>
  );
}

/** Olive robot on treads, with its binocular eyes. */
function Robot() {
  const olive = <meshStandardMaterial color="#6f7436" roughness={0.45} metalness={0.3} flatShading />;
  const dark = <meshStandardMaterial color="#35361f" roughness={0.7} />;
  return (
    <group position={[0.775, 0, 0.25]} rotation={[0, -0.45, 0]}>
      {[-0.028, 0.028].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.012, 0.004]} castShadow>
            <boxGeometry args={[0.022, 0.024, 0.062]} />
            {dark}
          </mesh>
          <mesh position={[x * 1.6, 0.047, 0.006]} rotation={[0.35, 0, 0]} castShadow>
            <boxGeometry args={[0.012, 0.038, 0.014]} />
            {olive}
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.048, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.066, 0.048, 0.046]} />
        {olive}
      </mesh>
      <mesh position={[0, 0.05, 0.0235]}>
        <boxGeometry args={[0.04, 0.024, 0.002]} />
        {dark}
      </mesh>
      <mesh position={[0, 0.079, 0]}>
        <cylinderGeometry args={[0.007, 0.007, 0.018, 8]} />
        {dark}
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.02, 0.099, 0.004]} rotation={[0, 0, side * -0.14]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.019, 0.017, 0.034, 10]} />
            {olive}
          </mesh>
          <mesh position={[0, 0, 0.0175]}>
            <circleGeometry args={[0.013, 16]} />
            <meshStandardMaterial color="#0d0d0c" roughness={0.15} />
          </mesh>
          <mesh position={[-0.004, 0.004, 0.018]}>
            <circleGeometry args={[0.0028, 8]} />
            <meshBasicMaterial color="#b9b6ac" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Blob({ at, scale, color }: { at: Vec3; scale: Vec3; color: string }) {
  return (
    <mesh position={at} scale={scale} castShadow receiveShadow>
      <sphereGeometry args={[1, 14, 10]} />
      <meshStandardMaterial color={color} roughness={0.4} envMapIntensity={0.4} />
    </mesh>
  );
}

/** Rubber duck dressed as a cow. */
function CowDuck() {
  return (
    <group position={[0.615, 0, 0.275]} rotation={[0, -0.6, 0]}>
      <Blob at={[0, 0.029, -0.006]} scale={[0.04, 0.03, 0.05]} color={WHITE} />
      <Blob at={[0, 0.047, -0.048]} scale={[0.014, 0.018, 0.014]} color={WHITE} />
      <Blob at={[0, 0.073, 0.016]} scale={[0.027, 0.027, 0.027]} color={WHITE} />
      <Blob at={[0, 0.066, 0.043]} scale={[0.015, 0.007, 0.012]} color="#d9909a" />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Blob at={[side * 0.011, 0.081, 0.039]} scale={[0.004, 0.005, 0.003]} color={BLACK} />
          <Blob at={[side * 0.027, 0.085, 0.01]} scale={[0.012, 0.006, 0.005]} color={BLACK} />
          <mesh position={[side * 0.013, 0.103, 0.012]} rotation={[0, 0, side * -0.4]} castShadow>
            <coneGeometry args={[0.005, 0.018, 8]} />
            <meshStandardMaterial color={BLACK} roughness={0.5} />
          </mesh>
          <Blob at={[side * 0.034, 0.035, side * 0.012 - 0.01]} scale={[0.009, 0.014, 0.017]} color={BLACK} />
        </group>
      ))}
      <Blob at={[0.012, 0.054, -0.02]} scale={[0.016, 0.006, 0.014]} color={BLACK} />
      <Blob at={[0, 0.047, 0.031]} scale={[0.007, 0.007, 0.005]} color={YELLOW} />
    </group>
  );
}

/** Red and white flower speckle printed on the candle glass. */
function glassTexture() {
  const map = canvasTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = "#b8393a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e8ddd2";
    for (let row = 0; row < 6; row += 1) {
      for (let col = 0; col < 17; col += 1) {
        const x = col * 32 + (row % 2) * 16;
        const y = 14 + row * 27;
        for (let petal = 0; petal < 6; petal += 1) {
          const angle = (petal * Math.PI) / 3;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8, 6, 2.6, angle, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.fillRect(0, 0, w, 6);
  });
  if (map) map.wrapS = THREE.RepeatWrapping;
  return map;
}

function Candle({ at }: { at: [number, number] }) {
  const glass = useMemo(() => glassTexture(), []);
  return (
    <group position={[at[0], 0, at[1]]}>
      <mesh position={[0, 0.036, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.034, 0.031, 0.072, 28, 1, true]} />
        <meshStandardMaterial map={glass ?? undefined} roughness={0.25} side={THREE.DoubleSide} envMapIntensity={0.5} />
      </mesh>
      <mesh position={[0, 0.056, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.0325, 24]} />
        <meshStandardMaterial color="#d6c9b4" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.062, 0]}>
        <cylinderGeometry args={[0.001, 0.001, 0.012, 6]} />
        <meshStandardMaterial color={BLACK} />
      </mesh>
    </group>
  );
}

export function Figurines() {
  return (
    <group>
      {/* Left: pig, pencil cube and the little herd. */}
      <Figure at={[-0.79, 0.15]} turn={0.5} unit={0.01} voxels={PIG} />
      <Figure at={[-0.685, 0.28]} turn={0.35} unit={0.0075} voxels={PENCIL_CUBE} />
      <Figure at={[-0.66, 0.085]} turn={0.45} unit={0.0082} voxels={COW} />
      <Figure at={[-0.59, -0.085]} turn={0.3} unit={0.0095} voxels={COW} />
      {/* Back edge, either side of the notepad. */}
      <Figure at={[-0.355, -0.3]} turn={0.25} unit={0.0095} voxels={FRIES} />
      <Book />
      <Candle at={[0.095, -0.315]} />
      <Figure at={[0.22, -0.28]} turn={-0.4} unit={0.0085} voxels={COW} />
      {/* Right: duck, robot and the second candle. */}
      <CowDuck />
      <Robot />
      <Candle at={[0.868, 0.095]} />
    </group>
  );
}
