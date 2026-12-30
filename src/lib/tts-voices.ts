export const FEMALE_VOICE_KEYS = new Set([
  "dba180a7-e6d8-4653-b740-e148a96ecdfe",
  "0c082bc7-ce81-42f6-966f-d9c725349912",
  "a853968a-5872-4e92-9c78-7a6941aff3dc",
  "5a8272ec-a110-40c8-af76-9085e0e711ec",
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93",
  "61c2659b-3761-40bf-b391-7b3a508a0464",
  "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d",
]);

/** Stable slot so each agent keeps the same voice across sessions. */
export const VOICE_SLOT: Record<string, number> = {
  "2e36ed18-c678-49af-abfd-0f3b8cd7c392": 0, // Bertrand
  "e8647bea-acaa-48eb-b05f-8ce95ced5caa": 1, // Hector
  "dba180a7-e6d8-4653-b740-e148a96ecdfe": 0, // Sylvie
  "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e": 2, // Guèze
  "0c082bc7-ce81-42f6-966f-d9c725349912": 1, // Caroline
  "a853968a-5872-4e92-9c78-7a6941aff3dc": 2, // Adèle
  "5a8272ec-a110-40c8-af76-9085e0e711ec": 3, // Olivia
  "db0ed474-4b3e-4228-961a-93062a72d4d1": 3, // Rémi
  "e5e6ef64-7976-4b58-9c75-ecc9ea077e87": 4, // Julien
  "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93": 4, // Mathilde
  "8b636d3c-aa2f-45f0-8b7f-85970a260710": 5, // Thomas
  "61c2659b-3761-40bf-b391-7b3a508a0464": 4, // Margot
  "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d": 0, // Camille
  "a7e40237-ff7e-4879-b78b-e1350e4fd5c2": 1, // Antoine
  "80138ca8-e7ef-4af0-ac84-3d5316369961": 3, // Hugo
  "grok-bot": 6,
};

export const OPENAI_FEMALE = ["nova", "shimmer", "coral", "sage", "ballad"] as const;
export const OPENAI_MALE = ["onyx", "echo", "ash", "alloy", "verse", "fable", "onyx"] as const;

/** Public ElevenLabs premade voices. Multilingual v2 speaks French with these. */
export const ELEVEN_FEMALE = [
  "21m00Tcm4TlvDq8ikWAM", // Rachel
  "EXAVITQu4vr4xnSDxMaL", // Bella
  "MF3mGyEYCl7XYWbV9V6O", // Elli
  "AZnzlk1XvdvUeBnXmlld", // Domi
  "ThT5KcBeYPX3keUQqHPh", // Dorothy
] as const;
export const ELEVEN_MALE = [
  "pNInz6obpgDQGcFmaJgB", // Adam
  "ErXwobaYiN019PkySvjV", // Antoni
  "VR6AewLTigWG4xSOukaG", // Arnold
  "yoZ06aMxZJJ28mfd3POQ", // Sam
  "TxGEqnHWrfWFTfGW9XjX", // Josh
  "JBFqnCBsd6RMkjVDRZzb", // George
  "onwK4e9ZLuTAKqWW03F9", // Daniel
] as const;

export function speakerGender(agentKey: string): "female" | "male" {
  return FEMALE_VOICE_KEYS.has(agentKey) ? "female" : "male";
}

export function voiceSlot(agentKey: string): number {
  return VOICE_SLOT[agentKey] ?? 0;
}
