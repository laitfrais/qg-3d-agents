import { createHmac } from "node:crypto";

export function signWebhook(body: string, secret: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export function webhookUrlAllowed(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local")) return false;
    if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function deliverWebhook(url: string, payload: unknown): Promise<"ok" | "timeout" | "error"> {
  const secret = process.env.WEBHOOK_SIGNING_SECRET?.trim() ?? "";
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = secret ? signWebhook(body, secret, timestamp) : "";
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
