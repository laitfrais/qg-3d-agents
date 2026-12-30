/*
 * Minecraft skins on boxes: UV layout of the 64x64 (and legacy 64x32) formats.
 * Parts face +Z; the character's right side is -X.
 */

import * as THREE from "three";

/** World size of one skin pixel: 32 pixels of height make 1.41 m. */
export const SKIN_PIXEL = 0.044;

export type SkinPartName = "head" | "body" | "rightArm" | "leftArm" | "rightLeg" | "leftLeg";

type PartSpec = {
  size: [number, number, number];
  uv: [number, number];
  overlay: [number, number] | null;
  /** Legacy skins draw the left limbs as mirrored right limbs. */
  mirror: boolean;
};

export function skinParts(slim: boolean, legacy: boolean): Record<SkinPartName, PartSpec> {
  const arm: [number, number, number] = [slim ? 3 : 4, 12, 4];
  const leg: [number, number, number] = [4, 12, 4];
  const modern = (uv: [number, number]) => (legacy ? null : uv);
  return {
    head: { size: [8, 8, 8], uv: [0, 0], overlay: [32, 0], mirror: false },
    body: { size: [8, 12, 4], uv: [16, 16], overlay: modern([16, 32]), mirror: false },
    rightArm: { size: arm, uv: [40, 16], overlay: modern([40, 32]), mirror: false },
    leftArm: { size: arm, uv: legacy ? [40, 16] : [32, 48], overlay: modern([48, 48]), mirror: legacy },
    rightLeg: { size: leg, uv: [0, 16], overlay: modern([0, 32]), mirror: false },
    leftLeg: { size: leg, uv: legacy ? [0, 16] : [16, 48], overlay: modern([0, 48]), mirror: legacy },
  };
}

/** A box of `size` skin pixels whose faces read the unfolded box at `uv`. */
export function skinBox(
  [w, h, d]: [number, number, number],
  [u, v]: [number, number],
  { legacy = false, mirror = false, grow = 0 }: { legacy?: boolean; mirror?: boolean; grow?: number } = {},
): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry((w + grow) * SKIN_PIXEL, (h + grow) * SKIN_PIXEL, (d + grow) * SKIN_PIXEL);
  const height = legacy ? 32 : 64;
  // BoxGeometry face order: +X (the character's left), -X, top, bottom, front, back.
  const left: [number, number, number, number] = [u + d + w, v + d, d, h];
  const right: [number, number, number, number] = [u, v + d, d, h];
  const faces: Array<[number, number, number, number]> = [
    mirror ? right : left,
    mirror ? left : right,
    [u + d, v, w, d],
    [u + d + w, v, w, d],
    [u + d, v + d, w, h],
    [u + 2 * d + w, v + d, w, h],
  ];
  const attribute = geometry.getAttribute("uv") as THREE.BufferAttribute;
  faces.forEach(([x, y, width, tall], face) => {
    let u0 = x / 64;
    let u1 = (x + width) / 64;
    if (mirror) [u0, u1] = [u1, u0];
    const top = 1 - y / height;
    const bottom = 1 - (y + tall) / height;
    const at = face * 4;
    attribute.setXY(at, u0, top);
    attribute.setXY(at + 1, u1, top);
    attribute.setXY(at + 2, u0, bottom);
    attribute.setXY(at + 3, u1, bottom);
  });
  attribute.needsUpdate = true;
  return geometry;
}

export function pixelTexture(source: HTMLImageElement | HTMLCanvasElement): THREE.Texture {
  const texture = new THREE.Texture(source);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Legacy skins often fill the unused hat area with a solid colour: it is not a hat. */
export function legacyHatIsSolid(image: HTMLImageElement | HTMLCanvasElement): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 32;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, 64, 32);
  const { data } = context.getImageData(32, 0, 32, 16);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) return false;
  return true;
}

const SHIRTS = ["#64748b", "#6b7f72", "#8a7564", "#726a86"];

/** Neutral procedural skin, when there is none or it cannot be loaded. */
export function fallbackSkin(seed: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const paint = (color: string, x: number, y: number, w: number, h: number) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };
  const shirt = SHIRTS[[...seed].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % SHIRTS.length];
  const tone = "#c9a58a";
  paint(tone, 0, 0, 32, 16); // head
  paint("#4a3b32", 0, 0, 32, 10); // hair
  paint(tone, 9, 10, 6, 6); // face
  paint("#ffffff", 9, 12, 2, 1);
  paint("#ffffff", 13, 12, 2, 1);
  paint("#2f3a4a", 10, 12, 1, 1);
  paint("#2f3a4a", 13, 12, 1, 1);
  paint("#8a6252", 11, 14, 2, 1);
  paint(shirt, 16, 16, 24, 16); // body
  for (const [x, y] of [[40, 16], [32, 48]]) {
    paint(shirt, x, y, 16, 16); // arms
    paint(tone, x, y + 12, 16, 4); // hands
  }
  for (const [x, y] of [[0, 16], [16, 48]]) {
    paint("#374151", x, y, 16, 16); // legs
    paint("#1f2937", x, y + 14, 16, 2); // shoes
  }
  return canvas;
}
