/** Lines agents exchange for the office itself: delivered, never shown as chat messages. */
export const SIGNAL_PREFIXES = ["[peer_contact]", "[npc_action]", "[global_meeting]", "qg_signal:"] as const;

export function isInternalSignal(content: string): boolean {
  const trimmed = content.trim();
  return SIGNAL_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}
