import type { AvatarLook } from "./types";

const SKINS = ["#f1c7a8", "#e0ac84", "#c68642", "#8d5524", "#f6d7c3", "#a86b45"];

function look(partial: Partial<AvatarLook> & Pick<AvatarLook, "shirt" | "hairStyle">): AvatarLook {
  return {
    skin: partial.skin ?? SKINS[0],
    hair: partial.hair ?? "#2b2118",
    hairStyle: partial.hairStyle,
    beard: partial.beard ?? "none",
    glasses: partial.glasses ?? "none",
    headwear: partial.headwear ?? "none",
    shirt: partial.shirt,
    pants: partial.pants ?? "#243044",
    shoes: partial.shoes ?? "#1a1a1a",
    accent: partial.accent ?? "#d9e4f5",
  };
}

/** Distinct low-poly looks keyed by agent external id. */
export const AVATAR_LOOKS: Record<string, AvatarLook> = {
  "2e36ed18-c678-49af-abfd-0f3b8cd7c392": look({
    skin: SKINS[0],
    hair: "#2a211c",
    hairStyle: "short",
    beard: "stubble",
    shirt: "#1f2a44",
    glasses: "square",
    accent: "#c9a227",
  }),
  "e8647bea-acaa-48eb-b05f-8ce95ced5caa": look({
    skin: SKINS[1],
    hair: "#1c1c1c",
    hairStyle: "wavy",
    shirt: "#2f5d73",
    headwear: "headphones",
    accent: "#d9e4f5",
  }),
  "dba180a7-e6d8-4653-b740-e148a96ecdfe": look({
    skin: SKINS[4],
    hair: "#6a4a32",
    hairStyle: "bun",
    shirt: "#3c4f3a",
    glasses: "round",
    accent: "#e8d7b0",
  }),
  "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e": look({
    skin: SKINS[0],
    hair: "#4a3728",
    hairStyle: "short",
    beard: "goatee",
    shirt: "#3d6b8c",
    glasses: "round",
  }),
  "0c082bc7-ce81-42f6-966f-d9c725349912": look({
    skin: SKINS[4],
    hair: "#3b2416",
    hairStyle: "bun",
    shirt: "#6b4c7a",
    glasses: "square",
  }),
  "a853968a-5872-4e92-9c78-7a6941aff3dc": look({
    skin: SKINS[1],
    hair: "#8a3b4a",
    hairStyle: "long",
    shirt: "#2f6f4e",
    headwear: "beret",
  }),
  "5a8272ec-a110-40c8-af76-9085e0e711ec": look({
    skin: SKINS[3],
    hair: "#1a120c",
    hairStyle: "long",
    shirt: "#355c7d",
    glasses: "round",
  }),
  "db0ed474-4b3e-4228-961a-93062a72d4d1": look({
    skin: SKINS[2],
    hair: "#0f0f0f",
    hairStyle: "short",
    beard: "stubble",
    shirt: "#3f6b5a",
    headwear: "beanie",
  }),
  "e5e6ef64-7976-4b58-9c75-ecc9ea077e87": look({
    skin: SKINS[1],
    hair: "#2a241c",
    hairStyle: "short",
    beard: "goatee",
    shirt: "#8a3b2a",
    headwear: "cap",
  }),
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93": look({
    skin: SKINS[0],
    hair: "#6a3a28",
    hairStyle: "wavy",
    shirt: "#c46b4a",
    glasses: "round",
  }),
  "8b636d3c-aa2f-45f0-8b7f-85970a260710": look({
    skin: SKINS[2],
    hair: "#141414",
    hairStyle: "short",
    beard: "full",
    shirt: "#2c4a5e",
    glasses: "square",
  }),
};

export function lookFor(externalId: string): AvatarLook {
  return (
    AVATAR_LOOKS[externalId] ??
    look({ skin: SKINS[0], hairStyle: "short", shirt: "#3d5270" })
  );
}
