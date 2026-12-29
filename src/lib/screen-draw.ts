import type { LivePayload, ScreenKind } from "./types";

export function contentSignature(kind: ScreenKind, payload: LivePayload | undefined): string {
  return `${kind}:${JSON.stringify(payload ?? {})}`;
}

export function drawScreen(
  canvas: HTMLCanvasElement,
  kind: ScreenKind,
  title: string,
  payload: LivePayload | undefined,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#0e1726";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#1b2a44";
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = "#e8eef8";
  ctx.font = "600 22px sans-serif";
  ctx.fillText(title, 18, 30);

  if (kind === "kpi") {
    const value = typeof payload?.value === "number" ? payload.value : 0;
    const unit = typeof payload?.unit === "string" ? payload.unit : "";
    const label = typeof payload?.label === "string" ? payload.label : "";
    const delta = typeof payload?.delta === "string" ? payload.delta : "";
    ctx.fillStyle = "#5b8cff";
    ctx.font = "700 64px sans-serif";
    ctx.fillText(`${value}${unit}`, 24, 140);
    ctx.fillStyle = "#93a4bd";
    ctx.font = "20px sans-serif";
    ctx.fillText(label, 24, 180);
    ctx.fillStyle = "#3ecf8e";
    ctx.fillText(delta, 24, 214);
    return;
  }

  if (kind === "agenda") {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    ctx.font = "20px sans-serif";
    items.slice(0, 6).forEach((item, index) => {
      const row = item as { time?: string; label?: string };
      const y = 84 + index * 36;
      ctx.fillStyle = "#5b8cff";
      ctx.fillText(row.time ?? "", 24, y);
      ctx.fillStyle = "#e8eef8";
      ctx.fillText(row.label ?? "", 110, y);
    });
    return;
  }

  if (kind === "leaderboard") {
    const rows = Array.isArray(payload?.rows) ? payload.rows : [];
    rows.slice(0, 6).forEach((item, index) => {
      const row = item as { name?: string; score?: number };
      const y = 84 + index * 36;
      ctx.fillStyle = "#93a4bd";
      ctx.font = "20px sans-serif";
      ctx.fillText(`${index + 1}. ${row.name ?? ""}`, 24, y);
      ctx.fillStyle = "#f0b429";
      ctx.fillText(String(row.score ?? ""), w - 70, y);
    });
    return;
  }

  const columns = Array.isArray(payload?.columns) ? (payload?.columns as string[]) : [];
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  ctx.fillStyle = "#93a4bd";
  ctx.font = "18px sans-serif";
  ctx.fillText(columns.join("   ·   "), 24, 78);
  rows.slice(0, 6).forEach((item, index) => {
    const cells = Array.isArray(item) ? item : [];
    ctx.fillStyle = "#e8eef8";
    ctx.font = "20px sans-serif";
    ctx.fillText(cells.map(String).join("    "), 24, 116 + index * 34);
  });
}
