/** Arrival lines are the only sentences ElevenLabs may speak. */

export const ARRIVAL_TTS_LIMIT = 280;

const ARRIVAL = /^[\p{L}][\p{L}'’ -]{0,40} a (?:besoin de ta validation pour|une question sur) .{1,220}\.$/u;

export function isArrivalAnnouncement(text: string): boolean {
  const spoken = text.trim();
  return spoken.length > 0 && spoken.length <= ARRIVAL_TTS_LIMIT && ARRIVAL.test(spoken);
}
