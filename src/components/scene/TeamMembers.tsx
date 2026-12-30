"use client";

/* The human team: a compact desk and a blocky character per data row. */

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ZONE_BOUNDS, pointInAabb } from "@/lib/building-plan";
import { SKIN_PIXEL, fallbackSkin, legacyHatIsSolid, pixelTexture, skinBox, skinParts, type SkinPartName } from "@/lib/minecraft-skin";
import { useQgStore } from "@/lib/store";
import { TEAM_PROJECT_ACCENT, TEAM_PROJECT_LABEL, teamDisplayName, teamMemberKey, teamSkinSrc } from "@/lib/team";
import { TEAM_DESK, assignTeamSlots, type TeamSlot } from "@/lib/team-slots";
import type { TeamMember } from "@/lib/types";
import { NameTag } from "./NameTag";

const px = SKIN_PIXEL;
/** Height of the chair seat: the hips of the character. */
const SEAT = 0.46;

export function TeamMembers() {
  const members = useQgStore((state) => state.teamMembers);
  const slots = useMemo(() => assignTeamSlots(members), [members]);
  return (
    <group>
      {members.map((member) => {
        const key = teamMemberKey(member);
        const slot = slots.get(key);
        return slot ? <Station key={key} memberKey={key} member={member} slot={slot} /> : null;
      })}
    </group>
  );
}

function Station({ member, memberKey, slot }: { member: TeamMember; memberKey: string; slot: TeamSlot }) {
  const [hovered, setHovered] = useState(false);
  const selected = useQgStore((state) => state.selectedTeamMemberKey === memberKey);
  const select = useQgStore((state) => state.selectTeamMember);
  const accent = TEAM_PROJECT_ACCENT[member.project];

  useEffect(
    () => () => {
      document.body.style.cursor = "";
    },
    [],
  );

  return (
    // Local +Z goes from the chair to the desk.
    <group
      position={[slot.seatX, 0, slot.seatZ]}
      onClick={(event) => {
        event.stopPropagation();
        select(memberKey);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "";
      }}
    >
      <Desk accent={accent} lit={!member.absent} />
      <Character member={member} />
      {selected ? (
        <mesh position={[0, 0.035, 0.25]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.62, 0.68, 32]} />
          <meshBasicMaterial color={accent} />
        </mesh>
      ) : null}
      <Label member={member} slot={slot} hovered={hovered} selected={selected} />
    </group>
  );
}

function Block({ at, size, color, glow = 0 }: { at: [number, number, number]; size: [number, number, number]; color: string; glow?: number }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.75} emissive={color} emissiveIntensity={glow} />
    </mesh>
  );
}

function Desk({ accent, lit }: { accent: string; lit: boolean }) {
  const { width, depth, height, seat } = TEAM_DESK;
  const screen = lit ? accent : "#111827";
  return (
    <group>
      {/* Stool with a low backrest. */}
      <Block at={[0, SEAT - 0.03, -0.02]} size={[0.38, 0.06, 0.36]} color="#3f3a36" />
      <Block at={[0, (SEAT - 0.06) / 2, -0.02]} size={[0.08, SEAT - 0.06, 0.08]} color="#57514b" />
      <Block at={[0, 0.02, -0.02]} size={[0.32, 0.04, 0.32]} color="#57514b" />
      <Block at={[0, SEAT + 0.17, -0.19]} size={[0.38, 0.3, 0.05]} color="#3f3a36" />

      <group position={[0, 0, seat]}>
        <Block at={[0, height - 0.025, 0]} size={[width, 0.05, depth]} color="#b08a5b" />
        {[-1, 1].map((side) => (
          <Block key={side} at={[side * (width / 2 - 0.04), (height - 0.05) / 2, 0]} size={[0.05, height - 0.05, depth - 0.08]} color="#4b4038" />
        ))}
        {/* Off centre, so the face stays visible from the front. */}
        <group position={[0.24, height, 0.12]}>
          <Block at={[0, 0.02, 0]} size={[0.16, 0.02, 0.1]} color="#1f2937" />
          <Block at={[0, 0.07, 0]} size={[0.04, 0.1, 0.03]} color="#1f2937" />
          <Block at={[0, 0.23, 0]} size={[0.4, 0.25, 0.04]} color="#1f2937" />
          <mesh position={[0, 0.23, -0.022]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.36, 0.21]} />
            <meshStandardMaterial color={screen} emissive={screen} emissiveIntensity={lit ? 0.55 : 0} />
          </mesh>
          <Block at={[0, 0.23, 0.022]} size={[0.09, 0.09, 0.006]} color={screen} glow={lit ? 0.5 : 0} />
        </group>
        <Block at={[-0.04, height + 0.012, -0.15]} size={[0.34, 0.024, 0.12]} color="#2b2f36" />
      </group>
    </group>
  );
}

type Skin = { texture: THREE.Texture; legacy: boolean; hat: boolean };

function skinOf(image: HTMLImageElement | HTMLCanvasElement): Skin {
  const legacy = image.width === image.height * 2;
  return { texture: pixelTexture(image), legacy, hat: !(legacy && legacyHatIsSolid(image)) };
}

/** The procedural skin first, then the real one once it has loaded. */
function useSkin(member: TeamMember): Skin {
  const src = teamSkinSrc(member);
  const neutral = useMemo(() => skinOf(fallbackSkin(member.handle)), [member.handle]);
  const [loaded, setLoaded] = useState<{ src: string; skin: Skin } | null>(null);

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    let skin: Skin | null = null;
    const image = new Image();
    image.onload = () => {
      if (cancelled || (image.width !== image.height && image.width !== image.height * 2)) return;
      skin = skinOf(image);
      setLoaded({ src, skin });
    };
    image.src = src;
    return () => {
      cancelled = true;
      skin?.texture.dispose();
    };
  }, [src]);
  useEffect(() => () => neutral.texture.dispose(), [neutral]);

  return loaded && loaded.src === src ? loaded.skin : neutral;
}

function Part({ name, skin, slim, opacity, position }: { name: SkinPartName; skin: Skin; slim: boolean; opacity: number; position: [number, number, number] }) {
  const { base, overlay } = useMemo(() => {
    const spec = skinParts(slim, skin.legacy)[name];
    const options = { legacy: skin.legacy, mirror: spec.mirror };
    const wanted = spec.overlay && (name !== "head" || skin.hat);
    return {
      base: skinBox(spec.size, spec.uv, options),
      overlay: wanted ? skinBox(spec.size, spec.overlay!, { ...options, grow: name === "head" ? 0.8 : 0.45 }) : null,
    };
  }, [name, skin, slim]);
  useEffect(
    () => () => {
      base.dispose();
      overlay?.dispose();
    },
    [base, overlay],
  );
  const faded = opacity < 1;
  return (
    <group position={position}>
      <mesh geometry={base} castShadow={!faded}>
        <meshStandardMaterial key={`${skin.texture.uuid}-${faded}`} map={skin.texture} roughness={0.9} transparent={faded} opacity={opacity} />
      </mesh>
      {overlay ? (
        <mesh geometry={overlay}>
          {/* The alpha test applies after the opacity: it has to follow it. */}
          <meshStandardMaterial key={`${skin.texture.uuid}-${faded}`} map={skin.texture} roughness={0.9} transparent={faded} opacity={opacity} alphaTest={0.5 * opacity} />
        </mesh>
      ) : null}
    </group>
  );
}

function Character({ member }: { member: TeamMember }) {
  const skin = useSkin(member);
  const slim = member.skinModel === "slim";
  const absent = member.absent;
  const opacity = absent ? 0.35 : 1;
  const head = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const left = useRef<THREE.Group>(null);
  const phase = useMemo(() => [...member.handle].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 17, [member.handle]);
  const armX = ((slim ? 3 : 4) / 2 + 4) * px;
  const rest = -0.35;

  useFrame(({ clock }) => {
    if (useQgStore.getState().paused) return;
    const t = clock.elapsedTime + phase;
    if (head.current) {
      head.current.rotation.set(absent ? 0.6 : 0.06, absent ? 0 : Math.sin(t * 0.55) * 0.22, 0);
    }
    if (right.current) right.current.rotation.x = absent ? rest : -1.08 + Math.sin(t * 9) * 0.07;
    if (left.current) left.current.rotation.x = absent ? rest : -1.08 + Math.sin(t * 9 + 2.1) * 0.07;
  });

  const part = { skin, slim, opacity };
  return (
    <group>
      <group position={[0, SEAT, 0]} rotation={[absent ? 0.16 : 0, 0, 0]}>
        <Part name="body" position={[0, 6 * px, 0]} {...part} />
        <group ref={head} position={[0, 12 * px, 0]} rotation={[absent ? 0.6 : 0.06, 0, 0]}>
          <Part name="head" position={[0, 4 * px, 0]} {...part} />
        </group>
        {/* Shoulders two pixels under the top of the torso, as in the game. */}
        <group ref={right} position={[-armX, 10 * px, 0]} rotation={[absent ? rest : -1.08, 0, 0]}>
          <Part name="rightArm" position={[0, -4 * px, 0]} {...part} />
        </group>
        <group ref={left} position={[armX, 10 * px, 0]} rotation={[absent ? rest : -1.08, 0, 0]}>
          <Part name="leftArm" position={[0, -4 * px, 0]} {...part} />
        </group>
      </group>
      {([["rightLeg", -2], ["leftLeg", 2]] as const).map(([name, x]) => (
        <group key={name} position={[x * px, SEAT + 2 * px, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <Part name={name} position={[0, -6 * px, 0]} {...part} />
        </group>
      ))}
    </group>
  );
}

/** HTML ignores walls: nothing from the office desk, and on foot only inside the same room. */
function useLabelVisible(room: string): boolean {
  const mode = useQgStore((state) => state.cameraMode);
  const [inside, setInside] = useState(false);
  useFrame(({ camera }) => {
    if (mode !== "fpv") return;
    const next = pointInAabb(camera.position.x, camera.position.z, ZONE_BOUNDS[room], 0.2);
    if (next !== inside) setInside(next);
  });
  return mode === "fpv" ? inside : mode !== "desk";
}

function Label({ member, slot, hovered, selected }: { member: TeamMember; slot: TeamSlot; hovered: boolean; selected: boolean }) {
  const visible = useLabelVisible(slot.room);
  const select = useQgStore((state) => state.selectTeamMember);
  if (!visible) return null;

  return (
    <>
      {/* First name, always shown, on the floor side in front of the desk. */}
      <NameTag
        id={`team:${teamMemberKey(member)}`}
        name={teamDisplayName(member)}
        absent={member.absent}
        accent={TEAM_PROJECT_ACCENT[member.project]}
        position={[0, 0.48, TEAM_DESK.seat + TEAM_DESK.depth / 2 + 0.04]}
        onClick={() => select(teamMemberKey(member))}
      />
      {selected ? (
        <Html position={[0, 1.55, 0]} center zIndexRange={[8, 7]}>
          <div className="w-52 -translate-y-1/2 rounded-xl border border-white/30 bg-[#f6f1e7]/95 p-2 text-left text-xs text-[#2a2118] shadow-lg" onPointerDown={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-1">
              <span className="truncate font-semibold">
                {teamDisplayName(member)}
                {member.firstName ? <span className="ml-1 font-normal text-[#6b5b4b]">{member.handle}</span> : null}
              </span>
              <button aria-label="Fermer" className="rounded p-0.5 hover:bg-black/10" onClick={() => select(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="rounded-full px-1.5 py-0.5 text-[10px] font-medium" style={{ background: `${TEAM_PROJECT_ACCENT[member.project]}33` }}>
                {TEAM_PROJECT_LABEL[member.project]}
              </span>
              <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white ${member.absent ? "bg-[#dc2626]" : "bg-[#16a34a]"}`}>
                {member.absent ? "ABSENT" : "En poste"}
              </span>
            </div>
            <p className="mt-1 text-[#4a3f33]">{member.currentWork || "Aucune tâche renseignée"}</p>
            {member.notionUrl ? (
              <a href={member.notionUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 font-medium underline">
                <ExternalLink className="h-3 w-3" />
                Ouvrir dans Notion
              </a>
            ) : null}
          </div>
        </Html>
      ) : hovered ? (
        <Html position={[0, 1.55, 0]} center zIndexRange={[6, 0]}>
          <span className="pointer-events-none whitespace-nowrap rounded-full bg-[#161b28]/90 px-2 py-0.5 text-[11px] font-medium text-white">{member.handle}</span>
        </Html>
      ) : null}
    </>
  );
}
