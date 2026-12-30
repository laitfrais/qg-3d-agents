"use client";

import { Billboard, Text } from "@react-three/drei";
import { useMemo, useRef, type RefObject } from "react";
import { DOORWAYS, ROOM_STYLE, WALLS, type WallSeg } from "@/lib/building-plan";
import { LEO_LOOK } from "@/lib/avatar-looks";
import { FURNITURE } from "@/lib/furniture-plan";
import { MAILBOXES } from "@/lib/office-plan";
import { getMailboxFlags } from "@/lib/office-sim";
import { useQgStore } from "@/lib/store";
import { InstancedBoxes, type BoxInstance } from "./InstancedBoxes";
import { Furniture } from "./Furniture";
import { CharacterModel } from "./CharacterModel";
import { LEO_MODEL } from "@/lib/character-models";
import { BrandMark, DoorPlate, plateWidth } from "./BrandMark";
import { LeoDesk } from "./LeoDesk";
import { LifeRoom } from "./LifeRoom";
import { isGlassWall } from "./label-sight";
import { CUT_HEIGHT, FacadeTracker, useAerial, useWallHeights, WallMounted } from "./wall-view";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const FLOORS: Array<{ id: string; x: number; z: number; w: number; d: number; style: string }> = [
  { id: "corridor-n", x: 0, z: -6.1, w: 25.2, d: 1.4, style: "corridor" },
  { id: "corridor-s", x: 0, z: 3.8, w: 25.2, d: 2.0, style: "corridor" },
  { id: "pause", x: -9.0, z: 7.8, w: 7.4, d: 5.8, style: "pause" },
  { id: "meeting", x: 0, z: 7.8, w: 10.2, d: 5.8, style: "meeting" },
  { id: "recube", x: 0, z: -9.7, w: 10.2, d: 5.6, style: "recube" },
  { id: "side-w", x: -11.8, z: -1.3, w: 1.7, d: 8.2, style: "corridor" },
  { id: "side-e", x: 11.8, z: -1.3, w: 1.7, d: 8.2, style: "corridor" },
  { id: "perso", x: -8, z: -1.3, w: 5.6, d: 8.0, style: "perso" },
  { id: "palajava", x: -9.0, z: -9.7, w: 7.4, d: 5.6, style: "palajava" },
  { id: "bedrock-pala", x: 7.1, z: -9.7, w: 3.6, d: 5.6, style: "palajava" },
  { id: "bedrock-ng", x: 10.85, z: -9.7, w: 3.7, d: 5.6, style: "bedrock-ng" },
  { id: "leo", x: 0, z: -1.3, w: 10.2, d: 8.0, style: "leo" },
  { id: "vilaoui", x: 8, z: -1.3, w: 5.6, d: 8.0, style: "vilaoui" },
  { id: "detente", x: 9.0, z: 7.8, w: 7.4, d: 5.8, style: "detente" },
];

const FLOOR_COLOR: Record<string, string> = {
  corridor: "#565047",
  vilaoui: ROOM_STYLE.vilaoui.floor,
  palajava: ROOM_STYLE.palajava.floor,
  "bedrock-ng": "#16142e",
  meeting: ROOM_STYLE.meeting.floor,
  leo: ROOM_STYLE.leo.floor,
  recube: ROOM_STYLE.recube.floor,
  perso: ROOM_STYLE.perso.floor,
  detente: ROOM_STYLE.detente.floor,
  pause: ROOM_STYLE.pause.floor,
};

const LIGHTS: Array<{ x: number; z: number; color: string }> = [
  { x: 0, z: -1.3, color: ROOM_STYLE.leo.light },
  { x: -8, z: -1.3, color: ROOM_STYLE.perso.light },
  { x: 0, z: -9.7, color: ROOM_STYLE.recube.light },
  { x: -9.0, z: 7.8, color: ROOM_STYLE.pause.light },
  { x: -9.0, z: -9.7, color: ROOM_STYLE.palajava.light },
  { x: 7.1, z: -9.7, color: ROOM_STYLE.palajava.light },
  { x: 10.85, z: -9.7, color: "#d9d7ff" },
  { x: 8, z: -1.3, color: ROOM_STYLE.vilaoui.light },
  { x: 0, z: 7.8, color: ROOM_STYLE.meeting.light },
  { x: 9.0, z: 7.8, color: ROOM_STYLE.detente.light },
  { x: 0, z: 3.8, color: ROOM_STYLE.corridor.light },
];

function wallStyle(id: string): string {
  if (id.startsWith("leo")) return ROOM_STYLE.leo.wall;
  if (id.startsWith("vilaoui")) return ROOM_STYLE.vilaoui.wall;
  if (id.startsWith("java")) return ROOM_STYLE.palajava.wall;
  if (id === "bedrock-s-b" || id.startsWith("bedrock-ng")) return ROOM_STYLE["bedrock-ng"].wall;
  if (id.startsWith("bedrock")) return ROOM_STYLE.bedrock.wall;
  if (id.startsWith("recube")) return ROOM_STYLE.recube.wall;
  if (id.startsWith("perso")) return ROOM_STYLE.perso.wall;
  if (id.startsWith("detente")) return ROOM_STYLE.detente.wall;
  if (id.startsWith("pause")) return ROOM_STYLE.pause.wall;
  if (id.startsWith("meeting")) return ROOM_STYLE.meeting.wall;
  return "#cdc5b6";
}

/** Walls shared by two rooms of different colours: [west face, east face]. */
const TWO_TONE: Record<string, [string, string]> = {
  "java-e": [ROOM_STYLE.palajava.wall, ROOM_STYLE.recube.wall],
  "bedrock-w": [ROOM_STYLE.recube.wall, ROOM_STYLE.bedrock.wall],
};

/** True when a wall end butts against another wall, so it can be closed flush. */
function joins(segment: WallSeg, x: number, z: number): boolean {
  return WALLS.some(
    (other) =>
      other !== segment &&
      (other.az === other.bz) !== (segment.az === segment.bz) &&
      x >= Math.min(other.ax, other.bx) - 0.01 &&
      x <= Math.max(other.ax, other.bx) + 0.01 &&
      z >= Math.min(other.az, other.bz) - 0.01 &&
      z <= Math.max(other.az, other.bz) + 0.01,
  );
}

/** Visual footprint of each wall: corners are filled, doorway jambs stay put. */
const SPANS = WALLS.map((segment, index) => {
  const alongX = segment.az === segment.bz;
  const half = segment.thickness / 2;
  const start = (alongX ? segment.ax : segment.az) - (joins(segment, segment.ax, segment.az) ? half : 0);
  const end = (alongX ? segment.bx : segment.bz) + (joins(segment, segment.bx, segment.bz) ? half : 0);
  return {
    segment,
    x: alongX ? (start + end) / 2 : segment.ax,
    z: alongX ? segment.az : (start + end) / 2,
    length: end - start,
    rotY: alongX ? Math.PI / 2 : 0,
    // A hair of difference per wall keeps overlapping corner tops from flickering.
    lift: index * 0.0004,
  };
});

export function Building() {
  const cameraMode = useQgStore((state) => state.cameraMode);
  const showCeiling = cameraMode === "fpv" || cameraMode === "desk";
  const aerial = useAerial();
  const heightOf = useWallHeights();
  const solid = SPANS.filter((span) => !isGlassWall(span.segment.id));
  const walls: BoxInstance[] = solid.flatMap((span) => {
    const height = heightOf(span.segment) + span.lift;
    const box = {
      x: span.x,
      y: height / 2,
      z: span.z,
      sx: span.segment.thickness,
      sy: height,
      sz: span.length,
      rotY: span.rotY,
      color: wallStyle(span.segment.id),
    };
    const faces = TWO_TONE[span.segment.id];
    if (!faces) return [box];
    // Two half-thickness slabs side by side (both walls run north to south).
    const half = span.segment.thickness / 2;
    return faces.map((color, i) => ({ ...box, x: span.x + (i - 0.5) * half, sx: half, color }));
  });
  const caps: BoxInstance[] = solid.map((span) => ({
    x: span.x,
    y: heightOf(span.segment) + span.lift + 0.025,
    z: span.z,
    sx: span.segment.thickness + 0.04,
    sy: 0.05,
    sz: span.length + 0.02,
    rotY: span.rotY,
  }));

  const flagL = useRef<THREE.Mesh>(null);
  const flagR = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const flags = getMailboxFlags();
    if (flagL.current) flagL.current.rotation.z = flags["mailbox-reception"] ? -0.9 : 0.2;
    if (flagR.current) flagR.current.rotation.z = flags["mailbox-kitchen"] ? -0.9 : 0.2;
  });

  return (
    <group>
      <FacadeTracker />
      {/* Ground out to the horizon, a paved apron, then the slab under every room. */}
      <mesh position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[89, 64]} />
        <meshStandardMaterial color="#565d69" roughness={1} envMapIntensity={0.2} />
      </mesh>
      <mesh position={[0, -0.1, -0.9]} receiveShadow>
        <boxGeometry args={[28.4, 0.14, 26.2]} />
        <meshStandardMaterial color="#8d8a84" roughness={0.95} />
      </mesh>
      <mesh position={[0, -0.005, -0.9]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[25.6, 23.4]} />
        <meshStandardMaterial color={FLOOR_COLOR.corridor} roughness={0.9} />
      </mesh>

      {FLOORS.map((floor) => (
        <mesh key={floor.id} position={[floor.x, 0.01, floor.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[floor.w, floor.d]} />
          <meshStandardMaterial color={FLOOR_COLOR[floor.style]} roughness={floor.style === "leo" ? 0.62 : 0.88} />
        </mesh>
      ))}
      <Parquet />

      <InstancedBoxes items={walls} color="#efeae1" castShadow receiveShadow />
      {aerial ? <InstancedBoxes items={caps} color="#b9ad99" receiveShadow /> : null}
      <GlassPartitions />
      <Doorways />
      <CorridorSign x={-11.75} text="PalaJava · Recube · Bedrock  →" />
      <CorridorSign x={11.75} text="←  PalaJava · Recube · Bedrock" />
      <Furniture />
      <LeoDesk />
      <LifeRoom />
      <CeilingLights />
      <StickyNotes />

      <LeoAvatar />
      <GrokTerminal />

      <BrandMark url="/brand/paladium/logo-icon.png" label="Salle PalaJava" position={[-12.55, 1.7, -11.3]} rotationY={Math.PI / 2} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[-9.0, 1.75, -12.35]} width={1.15} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[-6.65, 1.55, -6.95]} rotationY={Math.PI} width={0.62} color="#ffd7bf" />

      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium Bedrock" position={[7.1, 1.75, -12.35]} width={1.05} color="#ffd7bf" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory Bedrock" position={[10.85, 1.75, -12.35]} width={1.05} color="#d9d7ff" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium Bedrock" position={[5.45, 1.7, -11.2]} rotationY={Math.PI / 2} color="#ffd7bf" />
      <BrandMark url="/brand/paladium/logo-icon.png" label="Paladium" position={[7.1, 1.55, -6.95]} rotationY={Math.PI} width={0.62} color="#ffd7bf" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory Bedrock" position={[12.55, 1.7, -11.6]} rotationY={-Math.PI / 2} color="#d9d7ff" />
      <BrandMark url="/brand/nationsglory/logo-icon.png" label="NationsGlory" position={[10.85, 1.55, -6.95]} rotationY={Math.PI} width={0.62} color="#d9d7ff" />
      <mesh position={[9.0, 0.04, -9.7]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.16, 5.4]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>

      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Salle Vilaoui" position={[8, 1.75, -5.22]} width={1.15} color="#c7d2fe" />
      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Vilaoui" position={[10.56, 1.7, -0.4]} rotationY={-Math.PI / 2} color="#c7d2fe" />
      <BrandMark url="/brand/vilaoui/logo-icon.png" label="Vilaoui" position={[6.2, 1.55, 2.62]} rotationY={Math.PI} width={0.62} color="#c7d2fe" />

      <BrandMark url="/brand/recube/logo-horizontal.png" label="Salle Recube" position={[-5.05, 1.7, -11.1]} rotationY={Math.PI / 2} width={2.1} height={0.52} />
      <BrandMark url="/brand/recube/logo-icon.png" label="Salle Recube" position={[5.05, 1.7, -11.0]} rotationY={-Math.PI / 2} width={1.2} color="#ddd6fe" />
      <BrandMark url="/brand/recube/logo-horizontal.png" label="Recube" position={[-3.0, 1.7, -12.35]} width={1.9} height={0.47} />
      <BrandMark url="/brand/recube/logo-icon.png" label="Recube" position={[2.4, 1.55, -6.95]} rotationY={Math.PI} width={0.75} color="#ddd6fe" />

      {/* One soft lamp per room: low decay and short range avoid hot spots and stacking. */}
      {LIGHTS.map((light) => (
        <pointLight key={`${light.x}-${light.z}`} position={[light.x, 2.35, light.z]} intensity={light.x !== 0 ? 2.8 : light.z === 3.8 ? 1.8 : 2.4} distance={9} decay={1.2} color={light.color} />
      ))}

      {showCeiling ? (
        <mesh position={[0, 3.26, -0.9]}>
          <boxGeometry args={[25.9, 0.12, 23.7]} />
          <meshStandardMaterial color="#f7f4ee" />
        </mesh>
      ) : null}

      <MailboxFlag meshRef={flagL} x={MAILBOXES["mailbox-reception"].x} z={MAILBOXES["mailbox-reception"].z} />
      <MailboxFlag meshRef={flagR} x={MAILBOXES["mailbox-kitchen"].x} z={MAILBOXES["mailbox-kitchen"].z} />

      <Tree x={-16.5} z={-6} />
      <Tree x={16.5} z={2} />
      <Tree x={-16} z={12.5} />
      <Tree x={16.5} z={-14} />
      <Tree x={4} z={14.8} />
    </group>
  );
}

function Parquet() {
  const texture = useMemo(() => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#6b4a2e";
    ctx.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const shade = 92 + ((row * 17 + col * 11) % 28);
        ctx.fillStyle = `rgb(${shade + 28}, ${shade - 8}, ${shade - 36})`;
        ctx.fillRect(col * 64 + (row % 2) * 8, row * 32, 60, 28);
      }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6, 4);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, []);
  if (!texture) return null;
  return (
    <mesh position={[0, 0.02, -1.3]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[10.0, 7.8]} />
      <meshStandardMaterial map={texture} roughness={0.55} />
    </mesh>
  );
}

function GlassPane() {
  return <meshPhysicalMaterial color="#dbeafe" transparent opacity={0.18} roughness={0.35} metalness={0.05} depthWrite={false} />;
}

function GlassPartitions() {
  const heightOf = useWallHeights();
  return (
    <group>
      {SPANS.filter((span) => isGlassWall(span.segment.id)).map((span) => {
        const height = heightOf(span.segment);
        return (
          <group key={span.segment.id} position={[span.x, 0, span.z]} rotation={[0, span.rotY, 0]}>
            <mesh position={[0, height / 2, 0]}>
              <boxGeometry args={[0.05, height, span.length]} />
              <GlassPane />
            </mesh>
            {/* Metal frame: top and bottom rails, one post at each end. */}
            {[height, 0.05].map((y) => (
              <mesh key={y} position={[0, y, 0]}>
                <boxGeometry args={[0.1, 0.06, span.length]} />
                <meshStandardMaterial color="#8a919c" roughness={0.4} metalness={0.5} />
              </mesh>
            ))}
            {[-1, 1].map((side) => (
              <mesh key={side} position={[0, height / 2, side * (span.length / 2 - 0.04)]}>
                <boxGeometry args={[0.1, height, 0.08]} />
                <meshStandardMaterial color="#8a919c" roughness={0.4} metalness={0.5} />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

type DoorSign = { label: string; color: string };

const DOOR_SIGNS: Record<string, DoorSign> = {
  palajava: { label: "Salle PalaJava", color: "#ff8a4c" },
  recube: { label: "Salle Recube", color: "#c4b5fd" },
  bedrock: { label: "Salle Bedrock", color: "#ff8a4c" },
  meeting: { label: "Salle de réunion", color: "#cbd5e1" },
  leo: { label: "Bureau de Léo", color: "#f8e7b0" },
  vilaoui: { label: "Salle Vilaoui", color: "#a5b4fc" },
  pause: { label: "Cafétéria", color: "#ffd9a8" },
  detente: { label: "Salle Détente", color: "#a7d8c8" },
  perso: { label: "Vie de Léo", color: "#ffd9a8" },
};

const LINTEL_Y = 2.35;

/*
 * Full height: a lintel closes each doorway and carries the room name on both
 * sides. Cutaway: the name stands on the low wall next to the door instead.
 */
function Doorways() {
  const aerial = useAerial();
  // Seated at the desk, Léo's own sign would only peek out from under the HUD.
  const atDesk = useQgStore((state) => state.cameraMode === "desk");
  return (
    <group>
      {DOORWAYS.map((doorway) => {
        const door: (typeof doorway) & Partial<DoorSign> = { ...doorway, ...DOOR_SIGNS[doorway.id] };
        const alongX = !door.alongZ;
        const lintel = WALLS.find((segment) => segment.id === door.wall);
        if (!lintel) return null;
        if (aerial) {
          if (!door.label) return null;
          // Beside the jamb, on whichever side the first wall segment sits.
          const side = door.wall.endsWith("-b") ? 1 : -1;
          const x = door.x + side * (door.width / 2 + plateWidth(door.label) / 2 + 0.1);
          return (
            <Billboard key={door.wall} position={[x, CUT_HEIGHT + 0.25, door.z]}>
              <DoorPlate label={door.label} position={[0, 0, 0]} color={door.color ?? "#f8fafc"} />
            </Billboard>
          );
        }
        const height = lintel.height - LINTEL_Y;
        const glass = isGlassWall(door.wall);
        return (
          <group key={door.wall} position={[door.x, 0, door.z]} rotation={[0, alongX ? 0 : Math.PI / 2, 0]}>
            <mesh position={[0, LINTEL_Y + height / 2, 0]}>
              <boxGeometry args={[door.width, height, glass ? 0.05 : lintel.thickness - 0.002]} />
              {glass ? <GlassPane /> : <meshStandardMaterial color={wallStyle(door.wall)} roughness={0.82} />}
            </mesh>
            {door.label && !(atDesk && door.wall === "leo-s-a")
              ? [1, -1].map((face) => (
                  <DoorPlate
                    key={face}
                    label={door.label ?? ""}
                    // Beside Léo's door, so the sign does not fill the desk view.
                    position={[door.wall === "leo-s-a" ? -3.7 : 0, LINTEL_Y + 0.21, face * (glass ? 0.06 : 0.18)]}
                    rotationY={face > 0 ? 0 : Math.PI}
                    color={door.color ?? "#f8fafc"}
                  />
                ))
              : null}
          </group>
        );
      })}
    </group>
  );
}

/** On the far wall of a side corridor: where the turn at its end leads. */
function CorridorSign({ x, text }: { x: number; text: string }) {
  return (
    <WallMounted position={[x, 1.7, -6.63]} halfWidth={0.8} top={0.18}>
      <mesh>
        <planeGeometry args={[1.6, 0.36]} />
        <meshStandardMaterial color="#2a2118" />
      </mesh>
      <Text position={[0, 0, 0.01]} fontSize={0.095} color="#f6efe2" anchorX="center" anchorY="middle">
        {text}
      </Text>
    </WallMounted>
  );
}

function CeilingLights() {
  // Glowing fixtures only: the rooms are lit by LIGHTS. Without a ceiling they would hang in mid-air.
  const aerial = useAerial();
  const spots: Array<[number, number]> = [
    [0, -1.2],
    [0, 2.2],
    [-3.2, -1.4],
    [3.2, -1.4],
    [0, 3.6],
    [-8, -1.3],
    [8, -1.3],
    [0, -9.7],
    [-9, 7.8],
    [9, 7.8],
    [-9.0, -9.7],
    [9.0, -9.7],
    [0, 7.8],
  ];
  return (
    <group visible={!aerial}>
      {spots.map(([x, z]) => (
        <group key={`${x}-${z}`} position={[x, 3.05, z]}>
          <mesh>
            <boxGeometry args={[0.7, 0.06, 0.22]} />
            <meshStandardMaterial color="#fff7ed" emissive="#ffe7c2" emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function StickyNotes() {
  const notes: Array<[number, number, number, string]> = [
    [5.05, 1.7, -1.6, "#f9a8d4"],
    [5.05, 1.95, -0.9, "#fde68a"],
    [-5.05, 1.65, -1.4, "#93c5fd"],
    [-5.05, 1.9, -0.6, "#86efac"],
    [-12.55, 1.55, -8.4, "#fdba74"],
    [12.55, 1.55, -8.4, "#fdba74"],
    [10.56, 1.55, 1.1, "#c7d2fe"],
    [5.05, 1.55, -8.5, "#ddd6fe"],
    [5.05, 1.85, -9.0, "#c4b5fd"],
  ];
  return (
    <group>
      {notes.map(([x, y, z, color]) => (
        <WallMounted
          key={`${x}-${y}`}
          position={[x, y, z]}
          rotationY={x > 0 ? -Math.PI / 2 : Math.PI / 2}
          halfWidth={0.14}
          top={0.14}
        >
          <mesh>
            <planeGeometry args={[0.28, 0.28]} />
            <meshStandardMaterial color={color} />
          </mesh>
        </WallMounted>
      ))}
    </group>
  );
}

function LeoAvatar() {
  const deskView = useQgStore((state) => state.cameraMode === "desk");
  if (deskView) return null;
  return (
    <group position={[0, 0, -2.68]} rotation={[0, 0, 0]}>
      <CharacterModel url={LEO_MODEL} look={LEO_LOOK} pose="sit" />
      <Billboard position={[0, 2.2, 0]}>
        <Text fontSize={0.18} color="#f8e7b0" anchorX="center" outlineWidth={0.012} outlineColor="#0b1220">
          Léo
        </Text>
      </Billboard>
    </group>
  );
}

const GROK = FURNITURE.find((piece) => piece.id === "grok")!;

function GrokTerminal() {
  const openDesk = useQgStore((state) => state.openDesk);
  return (
    <group
      position={[GROK.x, 0, GROK.z]}
      onClick={(event) => {
        event.stopPropagation();
        openDesk("grok");
      }}
    >
      <mesh position={[0, 0.55, 0]} castShadow>
        <boxGeometry args={[0.55, 1.1, 0.28]} />
        <meshStandardMaterial color="#1b2430" />
      </mesh>
      <mesh position={[0, 0.82, 0.15]}>
        <boxGeometry args={[0.4, 0.28, 0.02]} />
        <meshStandardMaterial color="#5b8cff" emissive="#1d4ed8" emissiveIntensity={0.4} />
      </mesh>
      <Billboard position={[0, 1.28, 0]}>
        <Text fontSize={0.12} color="#dbeafe" anchorX="center" outlineWidth={0.01} outlineColor="#0b1220">
          Grok Bot
        </Text>
      </Billboard>
    </group>
  );
}

function MailboxFlag({
  meshRef,
  x,
  z,
}: {
  meshRef: RefObject<THREE.Mesh | null>;
  x: number;
  z: number;
}) {
  return (
    <mesh ref={meshRef} position={[x + (x < 0 ? 0.2 : -0.2), 1.36, z]}>
      <boxGeometry args={[0.12, 0.04, 0.28]} />
      <meshStandardMaterial color="#e23b3b" />
    </mesh>
  );
}

function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.16, 0.9, 8]} />
        <meshStandardMaterial color="#6b4a2b" />
      </mesh>
      <mesh position={[0, 1.4, 0]} castShadow>
        <icosahedronGeometry args={[0.75, 1]} />
        <meshStandardMaterial color="#4c7a52" flatShading roughness={0.9} />
      </mesh>
    </group>
  );
}
