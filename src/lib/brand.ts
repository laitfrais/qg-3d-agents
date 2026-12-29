export type BrandId = "recube" | "vilaoui" | "paladium" | "nationsglory" | "leo" | "direction";

export type BrandLook = {
  id: BrandId;
  label: string;
  floor: string;
  wall: string;
  accent: string;
  light: string;
  logo: string;
};

export const BRANDS: Record<BrandId, BrandLook> = {
  recube: {
    id: "recube",
    label: "Salle Recube",
    floor: "#2e1065",
    wall: "#4c1d95",
    accent: "#7c3aed",
    light: "#ddd6fe",
    logo: "/brand/recube/logo-icon.png",
  },
  vilaoui: {
    id: "vilaoui",
    label: "Salle Vilaoui",
    floor: "#1e1b4b",
    wall: "#312e81",
    accent: "#818cf8",
    light: "#c7d2fe",
    logo: "/brand/vilaoui/logo-icon.png",
  },
  paladium: {
    id: "paladium",
    label: "Paladium",
    floor: "#2a160c",
    wall: "#3f2414",
    accent: "#ff5c00",
    light: "#ffd7bf",
    logo: "/brand/paladium/logo-icon.png",
  },
  nationsglory: {
    id: "nationsglory",
    label: "NationsGlory",
    floor: "#16142e",
    wall: "#24214a",
    accent: "#6864ff",
    light: "#d9d7ff",
    logo: "/brand/nationsglory/logo-icon.png",
  },
  leo: {
    id: "leo",
    label: "Bureau de Léo",
    floor: "#6b4a2e",
    wall: "#d8c3a4",
    accent: "#d6b25e",
    light: "#ffe2b0",
    logo: "",
  },
  direction: {
    id: "direction",
    label: "Antichambre Direction",
    floor: "#2c3344",
    wall: "#e7e1d6",
    accent: "#94a3b8",
    light: "#dbe4f0",
    logo: "",
  },
};
