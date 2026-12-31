import { FEMALE_AGENTS } from "./avatar-looks";

const MODELS: Record<string, string> = {
  "2e36ed18-c678-49af-abfd-0f3b8cd7c392": "/models/characters/men-Business_Man.glb",
  "e8647bea-acaa-48eb-b05f-8ce95ced5caa": "/models/characters/men-Casual_Character.glb",
  "dba180a7-e6d8-4653-b740-e148a96ecdfe": "/models/characters/women-Formal.glb",
  "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e": "/models/characters/men-Casual_2.glb",
  "0c082bc7-ce81-42f6-966f-d9c725349912": "/models/characters/women-Suit.glb",
  "a853968a-5872-4e92-9c78-7a6941aff3dc": "/models/characters/women-Casual.glb",
  "5a8272ec-a110-40c8-af76-9085e0e711ec": "/models/characters/women-Casual.glb",
  "db0ed474-4b3e-4228-961a-93062a72d4d1": "/models/characters/men-Casual_Hoodie.glb",
  "e5e6ef64-7976-4b58-9c75-ecc9ea077e87": "/models/characters/men-Casual_Character.glb",
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93": "/models/characters/women-Worker.glb",
  "8b636d3c-aa2f-45f0-8b7f-85970a260710": "/models/characters/men-Worker.glb",
  "61c2659b-3761-40bf-b391-7b3a508a0464": "/models/characters/women-Formal.glb",
  "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d": "/models/characters/women-Casual.glb",
  "a7e40237-ff7e-4879-b78b-e1350e4fd5c2": "/models/characters/men-Business_Man.glb",
  "80138ca8-e7ef-4af0-ac84-3d5316369961": "/models/characters/men-Casual_Hoodie.glb",
  "b4ecf59a-3bd5-469e-bff9-ad1b8f9d4167": "/models/characters/men-Casual_Hoodie.glb",
  "4776e284-f119-41bb-905c-1abb85c0f591": "/models/characters/men-Casual_2.glb",
};

export const LEO_MODEL = "/models/characters/men-Business_Man.glb";

export function modelFor(externalId: string): string {
  return MODELS[externalId] ?? (FEMALE_AGENTS.has(externalId) ? "/models/characters/women-Casual.glb" : "/models/characters/men-Casual_Character.glb");
}

export const CHARACTER_URLS = [...new Set([...Object.values(MODELS), LEO_MODEL])];
export const FURNITURE_URLS = [
  "/models/furniture/desk.glb",
  "/models/furniture/chairdesk.glb",
  "/models/furniture/computerscreen.glb",
  "/models/furniture/computerkeyboard.glb",
  "/models/furniture/laptop.glb",
  "/models/furniture/pottedplant.glb",
  "/models/furniture/plantsmall1.glb",
  "/models/furniture/bookcaseopen.glb",
  "/models/furniture/lamproundfloor.glb",
  "/models/furniture/loungechair.glb",
  "/models/furniture/kaykit-chair.glb",
  "/models/furniture/loungesofa.glb",
  "/models/furniture/loungesofalong.glb",
  "/models/furniture/tablecoffee.glb",
  "/models/furniture/rugrectangle.glb",
  "/models/furniture/ruground.glb",
  "/models/furniture/bookcaseclosed.glb",
  "/models/furniture/lampsquarefloor.glb",
  "/models/furniture/wallwindow.glb",
  "/models/furniture/plantsmall2.glb",
  "/models/furniture/lamproundtable.glb",
];
