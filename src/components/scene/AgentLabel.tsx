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

/** Canvas pixels per on-screen pixel, so the text stays crisp. */
const RESOLUTION = 3;
const PHOTO = 38;
const PAD = 7;
const GAP = 8;
/** Screen band covered by the top HUD buttons. */
const HUD_HEIGHT = 56;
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

export function AgentLabel({
  agent,
  status,
  color,
  subject,
  height,
  emphasis,
}: {
  agent: AgentRecord;
  status: string;
  color: string;
  subject: string;
  /** World height of the bottom edge above the floor. */
  height: number;
  /** Size multiplier: the speaker reads slightly larger than the queue. */
  emphasis: number;
}) {
  const sprite = useRef<THREE.Sprite>(null);
  const photo = usePhoto(agent);
  const label = useMemo(
    () => paint({ name: agent.name, status, color, subject }, photo),
    [agent.name, status, color, subject, photo],
  );
  useEffect(() => () => label.texture.dispose(), [label]);

  useFrame(({ camera, size }) => {
    const node = sprite.current;
    if (!node?.parent || !(camera instanceof THREE.PerspectiveCamera)) return;
    node.parent.getWorldPosition(anchor);
    anchor.y += height;
    const distance = camera.position.distanceTo(anchor);
    // Moving along the view ray keeps the same spot on screen; walls still occlude.
    anchor.lerp(camera.position, Math.min(PULL, distance / 2) / distance);
    node.position.copy(anchor);
    node.parent.worldToLocal(node.position);
    anchor.applyMatrix4(camera.matrixWorldInverse);
    const depth = -anchor.z;
    if (depth <= 0) return;

    // Constant size on screen up close, gently smaller far away.
    const fit = THREE.MathUtils.clamp(size.height / 900, 0.68, 1.15);
    const pixels = fit * emphasis * THREE.MathUtils.clamp(9 / distance, 0.7, 1);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const worldPerPixel = (2 * depth * tan) / size.height;
    node.scale.set(label.width * pixels * worldPerPixel, label.height * pixels * worldPerPixel, 1);

    // Slide the tag down rather than letting it disappear under the top HUD.
    const bottomY = size.height / 2 - anchor.y / worldPerPixel;
    const tall = label.height * pixels;
    const overflow = bottomY > 0 ? HUD_HEIGHT - (bottomY - tall) : 0;
    node.center.set(0.5, THREE.MathUtils.clamp(overflow / tall, 0, 1));
  });

  return (
    <sprite ref={sprite} position={[0, height, 0]} center={[0.5, 0]} renderOrder={10}>
      <spriteMaterial map={label.texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
