export type NpcActionDef = {
  type: string;
  label: string;
  badge: string;
  destination: "mailbox-reception" | "mailbox-kitchen";
  durationSec: number;
  objectEffect: "flag-up" | "flag-down";
};

export const NPC_ACTIONS: Record<string, NpcActionDef> = {
  send_mail: {
    type: "send_mail",
    label: "Dépose un courrier",
    badge: "Courrier",
    destination: "mailbox-reception",
    durationSec: 6,
    objectEffect: "flag-up",
  },
  collect_mail: {
    type: "collect_mail",
    label: "Relève le courrier",
    badge: "Boîte",
    destination: "mailbox-kitchen",
    durationSec: 5,
    objectEffect: "flag-down",
  },
};

export function getNpcAction(type: string): NpcActionDef | null {
  return NPC_ACTIONS[type] ?? null;
}
