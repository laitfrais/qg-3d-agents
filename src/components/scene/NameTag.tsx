"use client";

/*
 * Small first-name tag of a team member: one canvas sprite, constant size on
 * screen, decluttered with the agent tags so none of them ever overlap.
 */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { placeLabel, releaseLabel } from "./label-layout";

const RESOLUTION = 3;
const HEIGHT = 17;
/** Agent tags rank from 0 to ~120: they keep their spot, names move around them. */
const RANK = 200;

function paint(name: string, absent: boolean, accent: string) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  const nameFont = `700 11px ${family}`;
  const absentFont = `700 8px ${family}`;
  context.font = nameFont;
  const nameWidth = Math.ceil(context.measureText(name).width);
  context.font = absentFont;
  const absentWidth = absent ? Math.ceil(context.measureText("ABSENT").width) + 8 : 0;
  const width = 6 + nameWidth + (absent ? absentWidth + 4 : 0) + 6;
  canvas.width = width * RESOLUTION;
  canvas.height = HEIGHT * RESOLUTION;
  context.scale(RESOLUTION, RESOLUTION);

  context.beginPath();
  context.roundRect(0.75, 0.75, width - 1.5, HEIGHT - 1.5, 6);
  context.fillStyle = "rgba(22, 27, 40, 0.92)";
  context.fill();
  context.strokeStyle = accent;
  context.lineWidth = 1.5;
  context.stroke();

  context.textBaseline = "middle";
  context.font = nameFont;
  context.fillStyle = "#ffffff";
  context.fillText(name, 6, HEIGHT / 2 + 0.5);
  if (absent) {
    context.beginPath();
    context.roundRect(6 + nameWidth + 4, 3, absentWidth, HEIGHT - 6, 4);
    context.fillStyle = "#dc2626";
    context.fill();
    context.font = absentFont;
    context.fillStyle = "#ffffff";
    context.fillText("ABSENT", 6 + nameWidth + 8, HEIGHT / 2 + 0.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, width };
}

const anchor = new THREE.Vector3();
const projected = new THREE.Vector3();

export function NameTag({
  id,
  name,
  absent,
  accent,
  position,
  onClick,
}: {
  id: string;
  name: string;
  absent: boolean;
  accent: string;
  /** Bottom centre of the tag, in the parent's space. */
  position: [number, number, number];
  onClick: () => void;
}) {
  const sprite = useRef<THREE.Sprite>(null);
  const label = useMemo(() => paint(name, absent, accent), [name, absent, accent]);
  useEffect(() => () => label.texture.dispose(), [label]);
  useEffect(() => () => releaseLabel(id), [id]);

  useFrame(({ camera, size, gl }) => {
    const node = sprite.current;
    if (!node?.parent || !(camera instanceof THREE.PerspectiveCamera)) return;
    node.getWorldPosition(anchor);
    projected.copy(anchor).project(camera);
    anchor.applyMatrix4(camera.matrixWorldInverse);
    const depth = -anchor.z;
    if (depth <= 0) return;

    // Upright phones see the open-space from far away: slightly smaller there.
    const fit = size.width < size.height && size.width < 768 ? 0.85 : THREE.MathUtils.clamp(size.height / 800, 0.9, 1.15);
    const worldPerPixel = (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / size.height;
    const wide = label.width * fit;
    const tall = HEIGHT * fit;
    node.scale.set(wide * worldPerPixel, tall * worldPerPixel, 1);

    const x = ((projected.x + 1) / 2) * size.width;
    const y = ((1 - projected.y) / 2) * size.height;
    const material = node.material as THREE.SpriteMaterial;
    if (x < -wide / 2 || x > size.width + wide / 2 || y < 0 || y - tall > size.height) {
      releaseLabel(id);
      node.center.set(0.5, 0);
      return;
    }
    const wanted = { left: x - wide / 2, top: y - tall, right: x + wide / 2, bottom: y };
    // A fixed rank (ties go by id): a moving camera must not reorder two names.
    const { dx, dy, hidden } = placeLabel(id, RANK, wanted, gl.domElement);
    node.center.set(0.5 - dx / wide, dy / tall);
    material.opacity = hidden ? 0 : 1;
  });

  return (
    <sprite
      ref={sprite}
      position={position}
      center={[0.5, 0]}
      renderOrder={9}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}
