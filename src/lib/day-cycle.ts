export type DayCycle = {
  hour: number;
  sunAngle: number;
  daylight: number;
  sunIntensity: number;
  ambientIntensity: number;
  hemiIntensity: number;
  skyTop: string;
  skyHorizon: string;
  isNight: boolean;
};

export function localHour(date = new Date()): number {
  return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
}

export function computeDayCycle(date = new Date()): DayCycle {
  const hour = localHour(date);
  const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
  const daylight = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI));
  const isNight = hour < 6.2 || hour > 20.2;
  // The sum of these (plus the room lamps) must keep a white wall below white at noon.
  const sunIntensity = 0.15 + daylight * 0.6;
  const ambientIntensity = 0.24 + daylight * 0.02;
  const hemiIntensity = 0.46 + daylight * 0.04;
  const skyTop = isNight ? "#070b16" : daylight > 0.55 ? "#6ea8e0" : "#f0a36b";
  const skyHorizon = isNight ? "#12182a" : daylight > 0.55 ? "#d7e7f5" : "#f6d2a8";
  return { hour, sunAngle, daylight, sunIntensity, ambientIntensity, hemiIntensity, skyTop, skyHorizon, isNight };
}
