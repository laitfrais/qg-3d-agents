"use client";

/*
 * Compact name tag of an agent: photo, first name, status pill and subject,
 * painted into one canvas texture on a sprite (one draw call, clickable).
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { agentInitials } from "@/lib/display";
import type { AgentRecord } from "@/lib/types";
import { useQgStore } from "@/lib/store";
import { placeLabel, releaseLabel } from "./label-layout";
import { sightFrom } from "./label-sight";

/** Canvas pixels per on-screen pixel, so the text stays crisp. */
const RESOLUTION = 3;
const PHOTO = 38;
const PAD = 7;
const GAP = 8;
/** How far the tag is pulled toward the camera, so its own agent cannot hide it. */
const PULL = 0.7;

type Content = { name: string; status: string; color: string; subject: string };

function usePhoto(agent: AgentRecord): HTMLImageElement | null {
  const local = `/avatars/${agent.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.png`;
  const remote = agent.avatarUrl;
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sources = remote && remote !== local ? [remote, local] : [local];
    const load = (index: number) => {
      if (cancelled || index >= sources.length) return;
      const image = new Image();
      // Required to upload a storage-hosted picture into a WebGL texture.
      image.crossOrigin = "anonymous";
      image.onload = () => {
        if (!cancelled) setPhoto(image);
      };
      image.onerror = () => load(index + 1);
      image.src = sources[index];
    };
    load(0);
    return () => {
      cancelled = true;
    };
  }, [local, remote]);

  return photo;
}

function paint({ name, status, color, subject }: Content, photo: HTMLImageElement | null) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const nameFont = `700 15px ${family}`;
  const statusFont = `600 11px ${family}`;
  const subjectFont = `500 12px ${family}`;
  const widthOf = (text: string, font: string) => {
    context.font = font;
    return context.measureText(text).width;
  };

  const textWidth = Math.ceil(
    Math.max(widthOf(name, nameFont), widthOf(status, statusFont) + 12, widthOf(subject, subjectFont)),
  );
  const width = PAD + PHOTO + GAP + textWidth + PAD + 3;
  const height = subject ? 62 : 48;
  canvas.width = width * RESOLUTION;
  canvas.height = height * RESOLUTION;
  context.scale(RESOLUTION, RESOLUTION);

  context.beginPath();
  context.roundRect(0.5, 0.5, width - 1, height - 1, 13);
  context.fillStyle = "rgba(22, 27, 40, 0.94)";
  context.fill();
  context.strokeStyle = "rgba(255, 255, 255, 0.22)";
  context.lineWidth = 1;
  context.stroke();

  const radius = PHOTO / 2;
  const cx = PAD + radius;
  const cy = height / 2;
  context.save();
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.clip();
  context.fillStyle = "#e9e2d3";
  context.fillRect(PAD, cy - radius, PHOTO, PHOTO);
  if (photo) {
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    context.drawImage(
      photo,
      (photo.naturalWidth - side) / 2,
      (photo.naturalHeight - side) / 2,
      side,
      side,
      PAD,
      cy - radius,
      PHOTO,
      PHOTO,
    );
  } else {
    context.fillStyle = "#2a2118";
    context.font = `700 14px ${family}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(agentInitials(name), cx, cy + 1);
  }
  context.restore();
  context.beginPath();
  context.arc(cx, cy, radius + 0.5, 0, Math.PI * 2);
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.stroke();

  const x = PAD + PHOTO + GAP;
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = nameFont;
  context.fillStyle = "#ffffff";
  context.fillText(name, x, 15);
  context.beginPath();
  context.roundRect(x, 24, widthOf(status, statusFont) + 12, 16, 8);
  context.fillStyle = color;
  context.fill();
  context.font = statusFont;
  context.fillStyle = "#101826";
  context.fillText(status, x + 6, 32.5);
  if (subject) {
    context.font = subjectFont;
    context.fillStyle = "#dbe3f0";
    context.fillText(subject, x, 50);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, width, height };
}

const anchor = new THREE.Vector3();
const projected = new THREE.Vector3();

export function AgentLabel({
  agent,
  status,
  color,
  subject,
  height,
  emphasis,
  rank,
}: {
  agent: AgentRecord;
  status: string;
  color: string;
  subject: string;
  /** World height of the bottom edge above the floor. */
  height: number;
  /** Size multiplier: the speaker reads slightly larger than the queue. */
  emphasis: number;
  /** Who keeps its spot when tags collide: lower first. */
  rank: number;
}) {
  const sprite = useRef<THREE.Sprite>(null);
  const photo = usePhoto(agent);
  const label = useMemo(
    () => paint({ name: agent.name, status, color, subject }, photo),
    [agent.name, status, color, subject, photo],
  );
  useEffect(() => () => label.texture.dispose(), [label]);

  useEffect(() => () => releaseLabel(agent.id), [agent.id]);

  useFrame(({ camera, size, gl }) => {
    const node = sprite.current;
    if (!node?.parent || !(camera instanceof THREE.PerspectiveCamera)) return;
    node.parent.getWorldPosition(anchor);
    // Seated at the desk, agents seen through glass get a faded tag, those behind a wall none.
    const desk = useQgStore.getState().cameraMode === "desk";
    const sight = desk ? sightFrom(camera.position.x, camera.position.z, anchor.x, anchor.z) : "clear";
    node.visible = sight !== "wall" && node.parent.visible;
    if (!node.visible) {
      releaseLabel(agent.id);
      return;
    }
    const faded = sight === "glass";
    const material = node.material as THREE.SpriteMaterial;
    material.opacity = faded ? 0.72 : 1;
    // Never half cut by a door frame: a tag is shown whole or not at all.
    material.depthTest = !desk;

    anchor.y += height;
    const distance = camera.position.distanceTo(anchor);
    // Moving along the view ray keeps the same spot on screen; walls still occlude.
    anchor.lerp(camera.position, Math.min(PULL, distance / 2) / distance);
    node.position.copy(anchor);
    node.parent.worldToLocal(node.position);
    projected.copy(anchor).project(camera);
    anchor.applyMatrix4(camera.matrixWorldInverse);
    const depth = -anchor.z;
    if (depth <= 0) return;

    // Constant size on screen up close, gently smaller far away.
    // Upright phones see the open-space from far away: smaller tags keep the rooms readable.
    const mode = useQgStore.getState().cameraMode;
    const narrowOverview = size.width < size.height && size.width < 768 && (mode === "openspace" || mode === "command");
    const fit = narrowOverview ? 0.5 : THREE.MathUtils.clamp(size.height / 900, 0.68, 1.15);
    const pixels = fit * emphasis * (faded ? 0.82 : 1) * THREE.MathUtils.clamp(9 / distance, 0.7, 1);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const worldPerPixel = (2 * depth * tan) / size.height;
    const wide = label.width * pixels;
    const tall = label.height * pixels;
    node.scale.set(wide * worldPerPixel, tall * worldPerPixel, 1);

    const x = ((projected.x + 1) / 2) * size.width;
    const y = ((1 - projected.y) / 2) * size.height;
    // Off screen tags neither move nor push the others.
    if (x < -wide / 2 || x > size.width + wide / 2 || y < 0 || y - tall > size.height) {
      releaseLabel(agent.id);
      node.center.set(0.5, 0);
      return;
    }
    const wanted = { left: x - wide / 2, top: y - tall, right: x + wide / 2, bottom: y };
    const { dx, dy, hidden } = placeLabel(agent.id, rank + (faded ? 100 : 0) + distance / 1000, wanted, gl.domElement);
    node.center.set(0.5 - dx / wide, dy / tall);
    // Faded rather than `visible`, which the next frame recomputes from the walls.
    if (hidden) material.opacity = 0;
  });

  return (
    <sprite ref={sprite} position={[0, height, 0]} center={[0.5, 0]} renderOrder={10}>
      <spriteMaterial map={label.texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
