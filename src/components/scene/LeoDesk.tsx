"use client";

import { RoundedBox } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { toast } from "sonner";
import { LEO_DESK } from "@/lib/office-plan";
import { effectiveLiveStatus } from "@/lib/status";
import { isAwaitingLeo } from "@/lib/awaiting";
import { useQgStore } from "@/lib/store";
import { DeskLamp, DeskTable, Keyboard, Mug, Plant, profile, Radio } from "./desk/props";
import { Figurines } from "./desk/figurines";
import { folderTexture, padTexture, paperTexture, plateTexture, tabTexture } from "./desk/textures";

const TOP = 0.78;
/**
 * The props are modelled in real meters, then enlarged as a whole: the seated
 * camera is fixed and wide, and this keeps every proportion between objects.
 */
const SCALE = 1.5;

export function LeoDesk() {
  return (
    // Turned half a turn: local +X is the viewer's right, +Z the near edge.
    <group position={[LEO_DESK.x, TOP, LEO_DESK.z]} rotation={[0, Math.PI, 0]} scale={SCALE}>
      <DeskTable floor={-TOP / SCALE} />
      <ValidationPad />
      <StampTray />
      <Notepad />
      <DeskMonitor />
      <DeskLamp />
      <Mug />
      <Radio />
      <Plant />
      <Keyboard />
      <Figurines />
    </group>
  );
}

const PAD = { width: 0.7, depth: 0.42, height: 0.008, z: 0.105 };
const FOLDER_HEIGHT = 0.007;
const FOLDER_COLORS = ["#b9a582", "#ab9672", "#c3b08c"];
const ACTIVE_FOLDER_COLOR = "#d3c29e";

function ValidationPad() {
  const validations = useQgStore((state) => state.validations);
  const selected = useQgStore((state) => state.selectedValidationId);
  const selectValidation = useQgStore((state) => state.selectValidation);
  const openDesk = useQgStore((state) => state.openDesk);
  const pending = validations.filter((item) => item.status === "pending");
  const leather = useMemo(() => padTexture(), []);
  const tab = useMemo(() => tabTexture(pending.length), [pending.length]);
  const folders = useMemo(() => FOLDER_COLORS.map((color) => folderTexture(color, false)), []);
  const activeFolder = useMemo(() => folderTexture(ACTIVE_FOLDER_COLOR, true), []);
  // Same fallback as the stamps: the highlighted folder is the one they will decide.
  const current = pending.some((item) => item.id === selected) ? selected : pending[0]?.id;
  useEffect(() => () => tab?.dispose(), [tab]);

  return (
    <group
      position={[0, 0, PAD.z]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("validations");
      }}
    >
      <RoundedBox args={[PAD.width, PAD.height, PAD.depth]} radius={0.0038} position={[0, PAD.height / 2, 0]} receiveShadow castShadow>
        <meshStandardMaterial color="#174a31" roughness={0.7} />
      </RoundedBox>
      <mesh position={[0, PAD.height + 0.0004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[PAD.width - 0.008, PAD.depth - 0.008]} />
        <meshStandardMaterial map={leather ?? undefined} roughness={0.68} envMapIntensity={0.5} />
      </mesh>

      {/* Label tab stitched over the front edge. */}
      <group position={[0, PAD.height, PAD.depth / 2 - 0.022]}>
        <RoundedBox args={[0.29, 0.01, 0.062]} radius={0.0045} position={[0, 0.005, 0]} castShadow>
          <meshStandardMaterial color="#4a301c" roughness={0.7} envMapIntensity={0.3} />
        </RoundedBox>
        <mesh position={[0, 0.0104, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.278, 0.0556]} />
          <meshStandardMaterial map={tab ?? undefined} roughness={0.75} envMapIntensity={0.3} />
        </mesh>
      </group>

      {pending.slice(0, 4).map((item, index) => {
        const active = current === item.id;
        return (
          <group
            key={item.id}
            position={[-0.045 + index * 0.038, PAD.height + FOLDER_HEIGHT * (index + 0.5) + 0.0006, -0.025 - index * 0.018]}
            rotation={[0, (index % 2 === 0 ? 1 : -1) * 0.11, 0]}
            onClick={(event) => {
              event.stopPropagation();
              selectValidation(item.id);
              openDesk("validations");
            }}
          >
            <RoundedBox args={[0.25, FOLDER_HEIGHT, 0.18]} radius={0.0025} castShadow receiveShadow>
              <meshStandardMaterial color={active ? ACTIVE_FOLDER_COLOR : "#9c8863"} emissive="#f0b429" emissiveIntensity={active ? 0.06 : 0} roughness={0.75} />
            </RoundedBox>
            <mesh position={[0, FOLDER_HEIGHT / 2 + 0.0003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[0.244, 0.174]} />
              <meshStandardMaterial map={(active ? activeFolder : folders[index % folders.length]) ?? undefined} roughness={0.82} envMapIntensity={0.35} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

const TRAY_TOP = 0.016;

function StampTray() {
  return (
    <group position={[-0.505, 0, 0.14]} rotation={[0, 0.14, 0]}>
      <RoundedBox args={[0.27, TRAY_TOP, 0.165]} radius={0.007} position={[0, TRAY_TOP / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#3d2314" roughness={0.45} />
      </RoundedBox>
      <Stamp x={-0.064} color="#17864a" label="Valider" decision="approved" />
      <Stamp x={0.064} color="#c62f22" label="Refuser" decision="rejected" />
    </group>
  );
}

const STAND_HEIGHT = 0.016;
// Turned wooden handle: collar, waist, swelling grip and the neck under the knob.
const HANDLE = profile([
  [0.001, 0], [0.03, 0], [0.031, 0.006], [0.024, 0.014], [0.013, 0.024], [0.0115, 0.036], [0.015, 0.052], [0.0185, 0.064], [0.0165, 0.074], [0.011, 0.079], [0.014, 0.083], [0.001, 0.084],
]);

function Stamp({
  x,
  color,
  label,
  decision,
}: {
  x: number;
  color: string;
  label: string;
  decision: "approved" | "rejected";
}) {
  const validations = useQgStore((state) => state.validations);
  const selected = useQgStore((state) => state.selectedValidationId);
  const decideValidation = useQgStore((state) => state.decideValidation);
  const selectValidation = useQgStore((state) => state.selectValidation);
  const [down, setDown] = useState(false);
  const plate = useMemo(() => plateTexture(label, color), [label, color]);
  const body = useRef<THREE.Group>(null);

  // Press: the stamp squashes against its stand, so it never leaves or enters it.
  useFrame((_, dt) => {
    const group = body.current;
    if (!group) return;
    group.scale.y = THREE.MathUtils.damp(group.scale.y, down ? 0.82 : 1, 28, dt);
  });

  return (
    <group
      position={[x, TRAY_TOP, 0]}
      onPointerDown={(event) => {
        event.stopPropagation();
        setDown(true);
      }}
      onPointerUp={() => setDown(false)}
      onPointerOut={() => setDown(false)}
      onClick={(event) => {
        event.stopPropagation();
        const pending = validations.filter((item) => item.status === "pending");
        const id = selected && pending.some((item) => item.id === selected) ? selected : pending[0]?.id;
        if (!id) {
          toast.message("Aucun dossier à décider");
          return;
        }
        void decideValidation(id, decision, "").then(() => {
          toast.success(decision === "approved" ? "Dossier validé" : "Dossier refusé");
          const next = useQgStore.getState().validations.find((item) => item.status === "pending");
          selectValidation(next?.id ?? null);
        });
      }}
    >
      <RoundedBox args={[0.09, STAND_HEIGHT, 0.086]} radius={0.005} position={[0, STAND_HEIGHT / 2, -0.026]} castShadow receiveShadow>
        <meshStandardMaterial color="#6b3d20" roughness={0.42} />
      </RoundedBox>
      <group ref={body} position={[0, STAND_HEIGHT, -0.026]}>
        <mesh position={[0, 0.005, 0]} castShadow>
          <cylinderGeometry args={[0.034, 0.034, 0.01, 32]} />
          <meshStandardMaterial color={color} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.01, 0]} castShadow>
          <latheGeometry args={[HANDLE, 32]} />
          <meshStandardMaterial color="#4a2512" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.043, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.0118, 0.0024, 8, 24]} />
          <meshStandardMaterial color="#d4b26a" roughness={0.3} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.106, 0]} scale={[1, 0.8, 1]} castShadow>
          <sphereGeometry args={[0.023, 28, 20]} />
          <meshStandardMaterial color={color} roughness={0.32} />
        </mesh>
      </group>
      <mesh position={[0, 0.0008, 0.046]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.112, 0.036]} />
        <meshStandardMaterial map={plate ?? undefined} roughness={0.6} />
      </mesh>
    </group>
  );
}

function Notepad() {
  const openDesk = useQgStore((state) => state.openDesk);
  const paper = useMemo(() => paperTexture(), []);
  return (
    <group
      position={[-0.07, 0, -0.232]}
      rotation={[0, 0.07, 0]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("reply");
      }}
    >
      <RoundedBox args={[0.18, 0.006, 0.222]} radius={0.0028} position={[0, 0.003, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#7c3a1d" roughness={0.6} />
      </RoundedBox>
      <RoundedBox args={[0.168, 0.009, 0.208]} radius={0.002} position={[0, 0.0105, 0.002]} castShadow receiveShadow>
        <meshStandardMaterial color="#e9e0c9" roughness={0.85} />
      </RoundedBox>
      <mesh position={[0, 0.0153, 0.002]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.163, 0.203]} />
        <meshStandardMaterial map={paper ?? undefined} roughness={0.85} />
      </mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-0.064 + i * 0.016, 0.0155, -0.101]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.0065, 0.0016, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#c9ccd1" roughness={0.3} metalness={0.8} />
        </mesh>
      ))}
      {/* Pen lying on the page. */}
      <group position={[0.025, 0.0215, 0.022]} rotation={[0, 0.62, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.006, 0.006, 0.13, 16]} />
          <meshStandardMaterial color="#1f2a44" roughness={0.25} metalness={0.4} />
        </mesh>
        <mesh position={[-0.076, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.006, 0.022, 16]} />
          <meshStandardMaterial color="#d4b26a" roughness={0.3} metalness={0.8} />
        </mesh>
        <mesh position={[0.04, 0.0062, 0]}>
          <boxGeometry args={[0.048, 0.002, 0.003]} />
          <meshStandardMaterial color="#d4b26a" roughness={0.3} metalness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

const SCREEN = { width: 0.54, height: 0.312 };

function DeskMonitor() {
  const canvas = useMemo(() => {
    if (typeof document === "undefined") return null;
    const element = document.createElement("canvas");
    element.width = 960;
    element.height = 555;
    drawMonitor(element);
    return element;
  }, []);
  const texture = useMemo(() => {
    if (!canvas) return null;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return map;
  }, [canvas]);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const clock = useRef(0);

  useEffect(() => {
    textureRef.current = texture;
  }, [texture]);

  useFrame((_, dt) => {
    clock.current += dt;
    const map = textureRef.current;
    if (!canvas || !map || clock.current < 0.4) return;
    clock.current = 0;
    drawMonitor(canvas);
    map.needsUpdate = true;
  });

  const centerY = 0.265;
  return (
    <group position={[0.615, 0, -0.215]} rotation={[0, -0.3, 0]}>
      <RoundedBox args={[0.21, 0.012, 0.14]} radius={0.0055} position={[0, 0.006, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#b9bdc4" roughness={0.3} metalness={0.75} />
      </RoundedBox>
      <RoundedBox args={[0.05, 0.22, 0.014]} radius={0.006} position={[0, 0.12, -0.035]} castShadow>
        <meshStandardMaterial color="#b9bdc4" roughness={0.3} metalness={0.75} />
      </RoundedBox>
      <RoundedBox args={[SCREEN.width + 0.018, SCREEN.height + 0.024, 0.022]} radius={0.008} position={[0, centerY, -0.017]} castShadow>
        <meshStandardMaterial color="#17191e" roughness={0.35} metalness={0.45} />
      </RoundedBox>
      <mesh position={[0, centerY + 0.003, -0.0055]}>
        <planeGeometry args={[SCREEN.width, SCREEN.height]} />
        {texture ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshBasicMaterial color="#171310" />}
      </mesh>
    </group>
  );
}

function drawMonitor(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const state = useQgStore.getState();
  const now = Date.now();
  let active = 0;
  let waiting = 0;
  let available = 0;
  let paused = 0;
  let done = 0;
  for (const agent of state.agents) {
    const live = state.states[agent.id];
    const status = live ? effectiveLiveStatus(live.status, live.observedAt, now) : "waiting_work";
    if (status === "working") active += 1;
    else if (status === "needs_input") continue;
    else if (status === "on_break") paused += 1;
    else if (status === "done") done += 1;
    else available += 1;
  }
  const pending = state.validations.filter((item) => item.status === "pending").length;
  waiting = state.agents.filter((agent) => !agent.hidden && isAwaitingLeo(agent.id, state.states[agent.id], state.validations, state.queueClearedAt[agent.id], state.repliedAt[agent.id])).length;
  const total = Math.max(state.agents.length, 1);
  const progress = Math.min(1, (active + done) / total);
  const time = new Date(now).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  ctx.fillStyle = "#1c1713";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e3a93c";
  ctx.fillRect(0, 0, canvas.width, 12);

  const card = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = "#2b231c";
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.fill();
  };

  card(28, 40, 340, 330);
  ctx.fillStyle = "#e9dcc4";
  ctx.font = "600 36px sans-serif";
  ctx.fillText("Pile du bureau", 54, 98);
  ctx.fillStyle = pending > 0 ? "#f2b53a" : "#f6efe2";
  ctx.font = "800 190px sans-serif";
  ctx.fillText(String(pending), 52, 278);
  ctx.fillStyle = "#cbbd9f";
  ctx.font = "500 30px sans-serif";
  ctx.fillText(pending === 0 ? "Bureau dégagé" : "à décider", 54, 338);

  ctx.fillStyle = "#f6efe2";
  ctx.font = "800 108px sans-serif";
  ctx.fillText(time, 408, 135);
  const rows: Array<[string, string, number]> = [
    ["#4ade80", "Agents actifs", active],
    ["#fb8b4b", "Qui t'attendent", waiting],
    ["#d9c58f", "En attente de travail", available + done],
    ["#a78bfa", "En pause", paused],
  ];
  rows.forEach(([color, label, value], i) => {
    const y = 208 + i * 52;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(424, y - 13, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#efe6d5";
    ctx.font = "600 38px sans-serif";
    ctx.fillText(label, 452, y);
    ctx.textAlign = "right";
    ctx.fillText(String(value), 925, y);
    ctx.textAlign = "left";
  });

  card(28, 396, 904, 132);
  ctx.fillStyle = "#e9dcc4";
  ctx.font = "600 36px sans-serif";
  ctx.fillText("Quêtes du jour", 54, 448);
  ctx.textAlign = "right";
  ctx.fillText(`${Math.round(progress * 100)} %`, 906, 448);
  ctx.textAlign = "left";
  ctx.fillStyle = "#14100d";
  ctx.fillRect(54, 474, 852, 28);
  ctx.fillStyle = "#34d399";
  ctx.fillRect(54, 474, 852 * progress, 28);
}
