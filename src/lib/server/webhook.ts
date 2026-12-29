import { createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

export function signWebhook(body: string, secret: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8) + octet;
  }
  return value >>> 0;
}

function ipv4InCidr(ip: string, base: string, bits: number): boolean {
  const value = ipv4ToInt(ip);
  const network = ipv4ToInt(base);
  if (value === null || network === null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (value & mask) === (network & mask);
}

function ipv4Blocked(ip: string): boolean {
  return (
    ipv4InCidr(ip, "0.0.0.0", 8) ||
    ipv4InCidr(ip, "10.0.0.0", 8) ||
    ipv4InCidr(ip, "100.64.0.0", 10) ||
    ipv4InCidr(ip, "127.0.0.0", 8) ||
    ipv4InCidr(ip, "169.254.0.0", 16) ||
    ipv4InCidr(ip, "172.16.0.0", 12) ||
    ipv4InCidr(ip, "192.0.0.0", 24) ||
    ipv4InCidr(ip, "192.0.2.0", 24) ||
    ipv4InCidr(ip, "192.168.0.0", 16) ||
    ipv4InCidr(ip, "198.18.0.0", 15) ||
    ipv4InCidr(ip, "198.51.100.0", 24) ||
    ipv4InCidr(ip, "203.0.113.0", 24) ||
    ipv4InCidr(ip, "224.0.0.0", 4) ||
    ipv4InCidr(ip, "240.0.0.0", 4)
  );
}

function expandIpv6(ip: string): string[] | null {
  const lower = ip.toLowerCase();
  if (lower.includes(".")) {
    const mapped = lower.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
    if (!mapped) return null;
    const v4 = ipv4ToInt(mapped[2]);
    if (v4 === null) return null;
    const high = ((v4 >>> 16) & 0xffff).toString(16);
    const low = (v4 & 0xffff).toString(16);
    return expandIpv6(`${mapped[1]}${high}:${low}`);
  }
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (head.some((part) => !/^[0-9a-f]{1,4}$/.test(part)) || tail.some((part) => !/^[0-9a-f]{1,4}$/.test(part))) {
    return null;
  }
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 0) return null;
  const filled = halves.length === 2 ? [...head, ...Array(missing).fill("0"), ...tail] : head;
  return filled.length === 8 ? filled.map((part) => part.padStart(4, "0")) : null;
}

function ipv6Blocked(ip: string): boolean {
  const parts = expandIpv6(ip);
  if (!parts) return true;
  const first = parseInt(parts[0], 16);
  if (parts.every((part, index) => (index === 7 ? part === "0001" : part === "0000"))) return true;
  if (parts.every((part) => part === "0000")) return true;
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  if (parts.slice(0, 5).every((part) => part === "0000") && parts[5] === "ffff") {
    const high = parseInt(parts[6], 16);
    const low = parseInt(parts[7], 16);
    const mapped = `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
    return ipv4Blocked(mapped);
  }
  return false;
}

function addressBlocked(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return ipv4Blocked(address);
  if (version === 6) return ipv6Blocked(address);
  return true;
}

function hostnameBlocked(host: string): boolean {
  if (!host || host.length > 253) return true;
  if (BLOCKED_HOSTS.has(host)) return true;
  if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) {
    return true;
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
  const version = isIP(host);
  if (version === 4 || version === 6) return addressBlocked(host);
  return false;
}

export function webhookUrlAllowed(url: string): boolean {
  try {
    if (url.length > 2048) return false;
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return !hostnameBlocked(host);
  } catch {
    return false;
  }
}

export async function webhookTargetSafe(url: string): Promise<boolean> {
  if (!webhookUrlAllowed(url)) return false;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(host)) return !addressBlocked(host);
  try {
    const records = await lookup(host, { all: true, verbatim: true });
    if (records.length === 0) return false;
    return records.every((record) => !addressBlocked(record.address));
  } catch {
    return false;
  }
}

export async function deliverWebhook(url: string, payload: unknown): Promise<"ok" | "timeout" | "error"> {
  const secret = process.env.WEBHOOK_SIGNING_SECRET?.trim() ?? "";
  if (!secret) return "error";
  if (!(await webhookTargetSafe(url))) return "error";

  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signWebhook(body, secret, timestamp);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-qg-timestamp": timestamp,
        "x-qg-signature": signature,
      },
      body,
      redirect: "error",
      signal: controller.signal,
    });
    return response.ok ? "ok" : "error";
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return "timeout";
    return "error";
  } finally {
    clearTimeout(timer);
  }
}
