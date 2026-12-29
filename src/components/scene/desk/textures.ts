import * as THREE from "three";

/** Canvas textures for the desk props (no network font or image needed). */
export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Deterministic pseudo random, so the grain is identical on every load. */
function random(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

export function woodTexture() {
  return canvasTexture(2048, 1024, (ctx, w, h) => {
    const rand = random(7);
    const planks = 5;
    const plankHeight = h / planks;
    const bases = ["#66402a", "#714932", "#5c3823", "#6c432b", "#623c27"];
    for (let p = 0; p < planks; p += 1) {
      const top = p * plankHeight;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, w, plankHeight);
      ctx.clip();
      ctx.fillStyle = bases[p];
      ctx.fillRect(0, top, w, plankHeight);
      for (let i = 0; i < 70; i += 1) {
        const y = top + rand() * plankHeight;
        const wave = 2 + rand() * 9;
        const phase = rand() * Math.PI * 2;
        const dark = rand() > 0.35;
        ctx.strokeStyle = dark ? `rgba(32, 15, 6, ${0.14 + rand() * 0.3})` : `rgba(196, 142, 96, ${0.07 + rand() * 0.15})`;
        ctx.lineWidth = 0.8 + rand() * (dark ? 3.5 : 7);
        ctx.beginPath();
        for (let x = 0; x <= w; x += 32) {
          const yy = y + Math.sin(x / 260 + phase) * wave + Math.sin(x / 97 + phase * 2) * wave * 0.3;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      if (p % 2 === 0) {
        const kx = 200 + rand() * (w - 400);
        const ky = top + plankHeight * (0.3 + rand() * 0.4);
        for (let ring = 6; ring > 0; ring -= 1) {
          ctx.strokeStyle = `rgba(52, 24, 10, ${0.34 - ring * 0.035})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(kx, ky, ring * 14, ring * 4.2, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.fillStyle = "rgba(45, 22, 10, 0.45)";
      ctx.fillRect(0, top, w, 2);
    }
  });
}

/** Green leather with a stitched (dashed) border. */
export function padTexture() {
  return canvasTexture(1024, 614, (ctx, w, h) => {
    const rand = random(11);
    ctx.fillStyle = "#174a31";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.07)";
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h, 1 + rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(0,0,0,0.28)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(19, 19, w - 38, h - 38, 14);
    ctx.stroke();
    ctx.strokeStyle = "#e4d9b4";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.setLineDash([17, 14]);
    ctx.beginPath();
    ctx.roundRect(34, 34, w - 68, h - 68, 10);
    ctx.stroke();
  });
}

/** Leather tab "À valider" with its round count badge. */
export function tabTexture(count: number) {
  return canvasTexture(640, 128, (ctx, w, h) => {
    ctx.fillStyle = "#5c3d24";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#dcc9a2";
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.setLineDash([]);
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f3e6c8";
    ctx.font = "800 68px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("À valider", 44, h / 2 + 3);
    ctx.fillStyle = "#eadbb8";
    ctx.beginPath();
    ctx.arc(w - 82, h / 2, 43, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b1c0c";
    ctx.font = "800 62px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(count), w - 82, h / 2 + 4);
  });
}

export function plateTexture(label: string, color: string) {
  return canvasTexture(256, 72, (ctx, w, h) => {
    ctx.fillStyle = "#d9ccb0";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = "#24150c";
    ctx.font = "900 52px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2 + 3);
  });
}

/** Manila folder holding a white sheet; the selected one gets an amber frame. */
export function folderTexture(color: string, active: boolean) {
  return canvasTexture(256, 180, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e4e2da";
    ctx.fillRect(30, 22, 196, 136);
    ctx.fillStyle = "#8a5a32";
    ctx.fillRect(48, 42, 100, 13);
    ctx.fillStyle = "#8b8f97";
    for (let i = 0; i < 5; i += 1) ctx.fillRect(48, 72 + i * 16, i === 4 ? 90 : 158, 5);
    if (active) {
      ctx.strokeStyle = "#9a4a0c";
      ctx.lineWidth = 11;
      ctx.strokeRect(6, 6, w - 12, h - 12);
    }
  });
}

export function paperTexture() {
  return canvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = "#f4edda";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(59,100,160,0.35)";
    for (let y = 56; y < h - 16; y += 28) ctx.fillRect(14, y, w - 28, 2);
    ctx.fillStyle = "rgba(190,60,50,0.45)";
    ctx.fillRect(44, 0, 2, h);
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(56, 80 + i * 28);
      for (let x = 56; x < 200 - i * 22; x += 8) ctx.lineTo(x, 80 + i * 28 - (x % 16 === 0 ? 8 : 1));
      ctx.stroke();
    }
  });
}

export function mugBandTexture() {
  return canvasTexture(1024, 192, (ctx, w, h) => {
    ctx.fillStyle = "#f5efe2";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#e4572e";
    ctx.fillRect(0, h - 40, w, 22);
    ctx.fillStyle = "#1f3a5f";
    ctx.fillRect(0, h - 16, w, 16);
    ctx.font = "900 62px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★ STUDIO", w / 2, 78);
  });
}

export function grilleTexture() {
  return canvasTexture(256, 200, (ctx, w, h) => {
    ctx.fillStyle = "#c9b48a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2b2118";
    for (let row = 0; row < 11; row += 1) {
      for (let col = 0; col < 13; col += 1) {
        ctx.beginPath();
        ctx.arc(16 + col * 19 + (row % 2) * 8, 13 + row * 17.5, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}
