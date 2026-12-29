"use client";

import { Text, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { LEO_DESK } from "@/lib/office-plan";
import { effectiveLiveStatus } from "@/lib/status";
import { useQgStore } from "@/lib/store";
import { toast } from "sonner";

const TOP = 0.78;

function woodTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#6b3f24";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i += 1) {
    ctx.strokeStyle = `rgba(${90 + (i % 5) * 8}, ${48 + (i % 4) * 6}, 24, 0.35)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, i * 9);
    ctx.bezierCurveTo(80, i * 9 + 4, 160, i * 9 - 3, 256, i * 9 + 2);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function LeoDesk() {
  const wood = useMemo(() => woodTexture(), []);
  return (
    <group position={[LEO_DESK.x, 0, LEO_DESK.z]}>
      <mesh position={[0, TOP / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.85, TOP, 1.42]} />
        <meshStandardMaterial map={wood ?? undefined} color="#8a5430" roughness={0.48} />
      </mesh>
      <mesh position={[0, 0.04, 0]} receiveShadow>
        <boxGeometry args={[2.7, 0.08, 1.28]} />
        <meshStandardMaterial color="#4a2c1a" roughness={0.7} />
      </mesh>

      <ValidationPad />
      <Stamp x={1.05} color="#1f8a4c" label="Valider" decision="approved" />
      <Stamp x={0.62} color="#b42318" label="Refuser" decision="rejected" />
      <Notepad />
      <DeskMonitor />
      <DeskLamp />
      <Mug />
      <Radio />
      <Plant />
      <Keyboard />
    </group>
  );
}

function ValidationPad() {
  const validations = useQgStore((state) => state.validations);
  const selected = useQgStore((state) => state.selectedValidationId);
  const selectValidation = useQgStore((state) => state.selectValidation);
  const openDesk = useQgStore((state) => state.openDesk);
  const pending = validations.filter((item) => item.status === "pending");

  return (
    <group position={[0.08, TOP + 0.012, 0.18]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(event) => {
          event.stopPropagation();
          openDesk("validations");
        }}
      >
        <planeGeometry args={[1.15, 0.78]} />
        <meshStandardMaterial color="#1f7a45" roughness={0.72} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[0.52, 0.56, 4]} />
        <meshBasicMaterial color="#d7f5e4" />
      </mesh>
      <Text rotation={[-Math.PI / 2, 0, Math.PI]} position={[0, 0.01, 0.28]} fontSize={0.08} color="#f4fff8" anchorX="center">
        À valider
      </Text>
      <mesh position={[0.42, 0.03, -0.28]}>
        <cylinderGeometry args={[0.08, 0.08, 0.03, 16]} />
        <meshStandardMaterial color="#f4fff8" />
      </mesh>
      <Text position={[0.42, 0.05, -0.28]} rotation={[-Math.PI / 2, 0, Math.PI]} fontSize={0.07} color="#14532d" anchorX="center" anchorY="middle">
        {String(pending.length)}
      </Text>
      {pending.slice(0, 4).map((item, index) => (
        <mesh
          key={item.id}
          position={[-0.08 + index * 0.03, 0.03 + index * 0.018, -0.02]}
          rotation={[-Math.PI / 2, 0, (index % 2 === 0 ? 1 : -1) * 0.08]}
          castShadow
          onClick={(event) => {
            event.stopPropagation();
            selectValidation(item.id);
            openDesk("validations");
          }}
        >
          <boxGeometry args={[0.42, 0.28, 0.02]} />
          <meshStandardMaterial color={selected === item.id ? "#f6e7c1" : index % 2 === 0 ? "#f3d7a1" : "#e7c48a"} />
        </mesh>
      ))}
    </group>
  );
}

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

  return (
    <group
      position={[x, TOP, 0.42]}
      onPointerDown={(event) => {
        event.stopPropagation();
        setDown(true);
      }}
      onPointerUp={() => setDown(false)}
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
      <mesh position={[0, down ? 0.03 : 0.05, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.08, 0.1, 16]} />
        <meshStandardMaterial color="#3f2a1d" roughness={0.45} />
      </mesh>
      <mesh position={[0, down ? 0.1 : 0.12, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 0.08, 12]} />
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
      <Text position={[0, 0.01, 0.16]} rotation={[-Math.PI / 2, 0, Math.PI]} fontSize={0.055} color="#f8efe4" anchorX="center">
        {label}
      </Text>
    </group>
  );
}

function Notepad() {
  const openDesk = useQgStore((state) => state.openDesk);
  return (
    <group
      position={[-0.95, TOP + 0.015, 0.38]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("reply");
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0.08]} castShadow>
        <boxGeometry args={[0.38, 0.48, 0.02]} />
        <meshStandardMaterial color="#f7f1e4" roughness={0.8} />
      </mesh>
      <mesh position={[0.02, 0.02, -0.16]} rotation={[0, 0.2, Math.PI / 2]}>
        <cylinderGeometry args={[0.008, 0.008, 0.28, 8]} />
        <meshStandardMaterial color="#1f2937" />
      </mesh>
    </group>
  );
}

function DeskMonitor() {
  const canvas = useMemo(() => {
    if (typeof document === "undefined") return null;
    const element = document.createElement("canvas");
    element.width = 640;
    element.height = 400;
    return element;
  }, []);
  const texture = useMemo(() => {
    if (!canvas) return null;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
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

  return (
    <group position={[-0.92, TOP, -0.4]}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <boxGeometry args={[0.62, 0.38, 0.04]} />
        <meshStandardMaterial color="#1a1f27" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.22, -0.024]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.56, 0.32]} />
        {texture ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshBasicMaterial color="#102018" />}
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.16, 0.08, 0.1]} />
        <meshStandardMaterial color="#111827" />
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
    else if (status === "needs_input") waiting += 1;
    else if (status === "on_break") paused += 1;
    else if (status === "done") done += 1;
    else available += 1;
  }
  const pending = state.validations.filter((item) => item.status === "pending").length;
  const total = Math.max(state.agents.length, 1);
  const progress = Math.min(1, (active + done) / total);
  const time = new Date(now).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  ctx.fillStyle = "#102018";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#d7f5e4";
  ctx.font = "600 28px sans-serif";
  ctx.fillText("Bureau de Léo", 28, 48);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 64px sans-serif";
  ctx.fillText(time, 28, 130);
  ctx.font = "500 24px sans-serif";
  ctx.fillStyle = "#86efac";
  ctx.fillText(`Pile du bureau  ${pending}`, 28, 180);
  ctx.fillStyle = "#e5e7eb";
  ctx.fillText(`Agents actifs  ${active}`, 28, 220);
  ctx.fillText(`Qui t'attendent  ${waiting}`, 28, 256);
  ctx.fillText(`Disponibles  ${available}`, 340, 220);
  ctx.fillText(`En pause  ${paused}`, 340, 256);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(28, 300, 580, 28);
  ctx.fillStyle = "#34d399";
  ctx.fillRect(28, 300, 580 * progress, 28);
  ctx.fillStyle = "#d1fae5";
  ctx.font = "500 20px sans-serif";
  ctx.fillText(`Quêtes du jour  ${Math.round(progress * 100)} %`, 28, 360);
}

function DeskLamp() {
  return (
    <group position={[1.05, TOP, -0.38]}>
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.08, 0.1, 0.04, 16]} />
        <meshStandardMaterial color="#2a2118" />
      </mesh>
      <mesh position={[0.08, 0.28, 0.04]} rotation={[0, 0, -0.5]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.46, 8]} />
        <meshStandardMaterial color="#d6d3d1" />
      </mesh>
      <mesh position={[0.22, 0.46, 0.08]} rotation={[0.6, 0, -0.4]} castShadow>
        <coneGeometry args={[0.12, 0.16, 16]} />
        <meshStandardMaterial color="#f5e6c8" emissive="#f6d48a" emissiveIntensity={0.35} />
      </mesh>
      <spotLight position={[0.22, 0.42, 0.1]} angle={0.55} penumbra={0.6} intensity={8} distance={4} color="#ffd7a1" castShadow />
    </group>
  );
}

function Mug() {
  return (
    <group position={[-1.15, TOP, 0.05]}>
      <mesh position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.05, 0.12, 16]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>
      <mesh position={[0.06, 0.06, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.035, 0.01, 8, 16]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
    </group>
  );
}

function Radio() {
  return (
    <group position={[1.15, TOP, 0.28]}>
      <mesh position={[0, 0.07, 0]} castShadow>
        <boxGeometry args={[0.28, 0.14, 0.12]} />
        <meshStandardMaterial color="#3f3a34" roughness={0.5} />
      </mesh>
      <mesh position={[-0.06, 0.08, 0.065]}>
        <circleGeometry args={[0.035, 16]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <mesh position={[0.07, 0.08, 0.065]}>
        <boxGeometry args={[0.08, 0.04, 0.01]} />
        <meshStandardMaterial color="#f0b429" emissive="#b45309" emissiveIntensity={0.3} />
      </mesh>
    </group>
  );
}

function Plant() {
  const { scene } = useGLTF("/models/furniture/plantsmall1.glb");
  const object = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.scale.setScalar(0.55);
    return cloned;
  }, [scene]);
  return <primitive object={object} position={[0.55, TOP, -0.48]} />;
}

function Keyboard() {
  const { scene } = useGLTF("/models/furniture/computerkeyboard.glb");
  const object = useMemo(() => {
    const cloned = scene.clone(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = 0.42 / Math.max(size.x, 0.001);
    cloned.scale.setScalar(scale);
    cloned.position.y = -box.min.y * scale;
    return cloned;
  }, [scene]);
  return <primitive object={object} position={[-0.42, TOP, -0.02]} />;
}
