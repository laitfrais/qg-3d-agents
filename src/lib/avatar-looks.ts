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
  "atlas-lea": look({ skin: SKINS[0], hair: "#3b2416", hairStyle: "long", shirt: "#3d6b8c", glasses: "round" }),
  "atlas-noah": look({ skin: SKINS[1], hair: "#1c1c1c", hairStyle: "short", beard: "stubble", shirt: "#2f6f4e" }),
  "atlas-ines": look({ skin: SKINS[4], hair: "#6b3a2a", hairStyle: "bun", shirt: "#8c4a62", glasses: "square" }),
  "atlas-hugo": look({ skin: SKINS[0], hair: "#c4a574", hairStyle: "wavy", shirt: "#3f4f78", headwear: "cap" }),
  "atlas-chloe": look({ skin: SKINS[1], hair: "#2a1a12", hairStyle: "curly", shirt: "#b5651d" }),
  "atlas-adam": look({ skin: SKINS[2], hair: "#111111", hairStyle: "short", beard: "full", shirt: "#445566", glasses: "round" }),
  "atlas-sarah": look({ skin: SKINS[4], hair: "#1a1a1a", hairStyle: "long", shirt: "#5b4b8a", headwear: "headphones" }),
  "atlas-louis": look({ skin: SKINS[0], hair: "#4a3728", hairStyle: "short", shirt: "#2c5f6e", beard: "goatee" }),

  "borealis-camille": look({ skin: SKINS[0], hair: "#7a4a2a", hairStyle: "wavy", shirt: "#1f6f8b" }),
  "borealis-yanis": look({ skin: SKINS[2], hair: "#0d0d0d", hairStyle: "short", beard: "stubble", shirt: "#3d5a40", headwear: "beanie" }),
  "borealis-emma": look({ skin: SKINS[4], hair: "#d8c3a5", hairStyle: "bun", shirt: "#7a3e5c", glasses: "round" }),
  "borealis-rayan": look({ skin: SKINS[3], hair: "#1a120c", hairStyle: "short", shirt: "#2b4c7e" }),
  "borealis-julie": look({ skin: SKINS[1], hair: "#3a2418", hairStyle: "long", shirt: "#4f6d3a", glasses: "square" }),
  "borealis-tom": look({ skin: SKINS[0], hair: "#222222", hairStyle: "mohawk", shirt: "#8a3b2a" }),
  "borealis-amina": look({ skin: SKINS[2], hair: "#1b120e", hairStyle: "curly", shirt: "#355c7d", headwear: "beret" }),
  "borealis-paul": look({ skin: SKINS[0], hair: "#5a4636", hairStyle: "short", beard: "full", shirt: "#3e4a3a", glasses: "round" }),

  "studio-manon": look({ skin: SKINS[4], hair: "#8a3b4a", hairStyle: "long", shirt: "#c46b4a" }),
  "studio-elias": look({ skin: SKINS[1], hair: "#2c2118", hairStyle: "wavy", shirt: "#2f4858", headwear: "headphones" }),
  "studio-nina": look({ skin: SKINS[0], hair: "#1f1a17", hairStyle: "bun", shirt: "#6b4c7a", glasses: "round" }),
  "studio-sami": look({ skin: SKINS[2], hair: "#141414", hairStyle: "short", beard: "stubble", shirt: "#3f6b5a" }),
  "studio-zoe": look({ skin: SKINS[4], hair: "#c9a36a", hairStyle: "curly", shirt: "#3d6d8c" }),
  "studio-mehdi": look({ skin: SKINS[2], hair: "#0f0f0f", hairStyle: "short", shirt: "#5a4632", headwear: "cap" }),

  "dir-claire": look({ skin: SKINS[0], hair: "#2a211c", hairStyle: "bun", shirt: "#1f2a44", glasses: "square" }),
  "dir-marc": look({ skin: SKINS[1], hair: "#3a332c", hairStyle: "short", beard: "stubble", shirt: "#243044" }),
  "dir-helene": look({ skin: SKINS[4], hair: "#6a4a32", hairStyle: "wavy", shirt: "#3c4f3a", glasses: "round" }),

  "admin-antoine": look({ skin: SKINS[0], hair: "#2b2b2b", hairStyle: "short", shirt: "#3a4a62" }),
  "admin-lucie": look({ skin: SKINS[1], hair: "#4a3020", hairStyle: "long", shirt: "#5c4a6a" }),
  "admin-karim": look({ skin: SKINS[2], hair: "#171717", hairStyle: "short", beard: "full", shirt: "#2f3d4c", glasses: "square" }),

  "acc-eva": look({ skin: SKINS[4], hair: "#3b2a22", hairStyle: "bun", shirt: "#8a5a3a" }),
  "acc-jules": look({ skin: SKINS[0], hair: "#2a241c", hairStyle: "short", shirt: "#3d5c4a", headwear: "cap" }),

  "ops-lina": look({ skin: SKINS[1], hair: "#1c1410", hairStyle: "curly", shirt: "#6a3f4a" }),
  "ops-victor": look({ skin: SKINS[0], hair: "#33302a", hairStyle: "wavy", shirt: "#2c4a5e", glasses: "round" }),
  "data-nora": look({ skin: SKINS[4], hair: "#5a3a28", hairStyle: "long", shirt: "#3f5d4a", glasses: "square" }),
  "infra-felix": look({ skin: SKINS[0], hair: "#22201c", hairStyle: "short", beard: "goatee", shirt: "#2a3344", headwear: "beanie" }),
  "design-jade": look({ skin: SKINS[1], hair: "#7a2f3a", hairStyle: "wavy", shirt: "#4a3f6b" }),
  "qa-omar": look({ skin: SKINS[2], hair: "#121212", hairStyle: "short", shirt: "#3d4f3a", glasses: "round" }),
};

export function lookFor(externalId: string): AvatarLook {
  return (
    AVATAR_LOOKS[externalId] ??
    look({ skin: SKINS[0], hairStyle: "short", shirt: "#3d5270" })
  );
}
