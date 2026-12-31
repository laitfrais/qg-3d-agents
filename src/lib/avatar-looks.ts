import type { AvatarLook } from "./types";

function look(partial: Partial<AvatarLook> & Pick<AvatarLook, "shirt" | "hairStyle">): AvatarLook {
  return {
    skin: partial.skin ?? "#e0ac84",
    hair: partial.hair ?? "#2b2118",
    hairStyle: partial.hairStyle,
    beard: partial.beard ?? "none",
    glasses: partial.glasses ?? "none",
    headwear: partial.headwear ?? "none",
    shirt: partial.shirt,
    pants: partial.pants ?? "#243044",
    shoes: partial.shoes ?? "#1a1a1a",
    accent: partial.accent ?? "#d9e4f5",
    jacket: partial.jacket,
    inner: partial.inner,
    tie: partial.tie,
    temples: partial.temples,
  };
}

/** Looks calés sur les portraits publics 512×512. */
export const AVATAR_LOOKS: Record<string, AvatarLook> = {
  "2e36ed18-c678-49af-abfd-0f3b8cd7c392": look({
    skin: "#e8b896",
    hair: "#3a2c24",
    temples: "#8a8178",
    hairStyle: "slick",
    shirt: "#1c2a4a",
    jacket: "#1c2a4a",
    inner: "#f4f1ea",
    tie: "#7a1f2b",
    pants: "#1a2233",
  }),
  "e8647bea-acaa-48eb-b05f-8ce95ced5caa": look({
    skin: "#8d5a3c",
    hair: "#141414",
    hairStyle: "short",
    shirt: "#9ec4e6",
    headwear: "headphones",
    pants: "#2a3344",
  }),
  "dba180a7-e6d8-4653-b740-e148a96ecdfe": look({
    skin: "#f0c7a8",
    hair: "#8a4b32",
    hairStyle: "bob",
    shirt: "#c4a484",
    jacket: "#c4a484",
    inner: "#f3ead8",
    glasses: "round",
    pants: "#3f3a36",
    accent: "#d4af67",
  }),
  "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e": look({
    skin: "#6b3f2a",
    hair: "#1a120c",
    hairStyle: "short",
    beard: "full",
    shirt: "#d4a017",
    jacket: "#d4a017",
    inner: "#f7f4ee",
    pants: "#3a3228",
  }),
  "0c082bc7-ce81-42f6-966f-d9c725349912": look({
    skin: "#d7b08a",
    hair: "#1c1410",
    hairStyle: "bun",
    shirt: "#2c3330",
    jacket: "#2c3330",
    inner: "#1f4d38",
    pants: "#24282c",
  }),
  "a853968a-5872-4e92-9c78-7a6941aff3dc": look({
    skin: "#f0c2a0",
    hair: "#2f8f8a",
    hairStyle: "short",
    shirt: "#c45c32",
    inner: "#f7f4ee",
    headwear: "headphones",
    pants: "#3a4450",
    accent: "#f4f1ea",
  }),
  "5a8272ec-a110-40c8-af76-9085e0e711ec": look({
    skin: "#6b3f2a",
    hair: "#1a100c",
    hairStyle: "afro",
    shirt: "#3d5c80",
    jacket: "#3d5c80",
    inner: "#f3ead8",
    pants: "#2a3140",
    accent: "#7a1f2b",
  }),
  "db0ed474-4b3e-4228-961a-93062a72d4d1": look({
    skin: "#e0b089",
    hair: "#8a6240",
    hairStyle: "wavy",
    beard: "stubble",
    shirt: "#2f5d45",
    pants: "#2c3330",
  }),
  "e5e6ef64-7976-4b58-9c75-ecc9ea077e87": look({
    skin: "#c6865a",
    hair: "#2a1c14",
    hairStyle: "curly",
    beard: "stubble",
    shirt: "#8a3b2a",
    jacket: "#8a3b2a",
    inner: "#8b9098",
    pants: "#3a3330",
  }),
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93": look({
    skin: "#f3c7a4",
    hair: "#d7b07a",
    hairStyle: "ponytail",
    shirt: "#e07a45",
    pants: "#3d4450",
  }),
  "8b636d3c-aa2f-45f0-8b7f-85970a260710": look({
    skin: "#a56b45",
    hair: "#1c1c1c",
    hairStyle: "short",
    shirt: "#243656",
    jacket: "#243656",
    inner: "#3a3f46",
    glasses: "square",
    pants: "#2a3140",
  }),
  "61c2659b-3761-40bf-b391-7b3a508a0464": look({
    skin: "#eec3a4",
    hair: "#7a3f22",
    hairStyle: "wavy",
    shirt: "#d96c4f",
    pants: "#34405c",
  }),
  "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d": look({
    skin: "#d9a074",
    hair: "#221813",
    hairStyle: "wavy",
    // On the women-Casual rig `inner` paints the top and `shirt` the trousers.
    inner: "#d49a2a",
    shirt: "#33404f",
    pants: "#33404f",
    accent: "#e6c36a",
  }),
  "a7e40237-ff7e-4879-b78b-e1350e4fd5c2": look({
    skin: "#e3ae88",
    hair: "#7b4526",
    hairStyle: "short",
    shirt: "#1f2c52",
    jacket: "#1f2c52",
    inner: "#e9eee4",
    tie: "#1f2c52",
    pants: "#4a4a48",
  }),
  "80138ca8-e7ef-4af0-ac84-3d5316369961": look({
    skin: "#dda277",
    hair: "#a8743f",
    hairStyle: "short",
    beard: "stubble",
    shirt: "#1f6673",
    jacket: "#1f6673",
    inner: "#17505b",
    pants: "#27313a",
  }),
  // Support Paladium: orange hoodie.
  "b4ecf59a-3bd5-469e-bff9-ad1b8f9d4167": look({
    skin: "#f1c9a5",
    hair: "#b5562b",
    hairStyle: "curly",
    glasses: "square",
    headwear: "headphones",
    shirt: "#ff5c00",
    pants: "#2b2f38",
  }),
  // Support NationsGlory: violet jacket.
  "4776e284-f119-41bb-905c-1abb85c0f591": look({
    skin: "#9a6344",
    hair: "#101010",
    hairStyle: "slick",
    beard: "full",
    headwear: "headphones",
    shirt: "#6864ff",
    jacket: "#6864ff",
    inner: "#e9e8ff",
    pants: "#23233a",
  }),
};

export function lookFor(externalId: string): AvatarLook {
  return (
    AVATAR_LOOKS[externalId] ??
    look({ skin: "#e0ac84", hairStyle: "short", shirt: "#3d5270" })
  );
}

export const FEMALE_AGENTS = new Set([
  "dba180a7-e6d8-4653-b740-e148a96ecdfe",
  "0c082bc7-ce81-42f6-966f-d9c725349912",
  "a853968a-5872-4e92-9c78-7a6941aff3dc",
  "5a8272ec-a110-40c8-af76-9085e0e711ec",
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93",
  "61c2659b-3761-40bf-b391-7b3a508a0464",
  "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d",
]);

export const LEO_LOOK: AvatarLook = look({
  skin: "#e2b48a",
  hair: "#2c241c",
  hairStyle: "short",
  shirt: "#243656",
  jacket: "#243656",
  inner: "#eef2f6",
  pants: "#1f2937",
});
