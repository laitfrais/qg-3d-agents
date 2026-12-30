import { readFile } from "node:fs/promises";
import { requireIdentity } from "../../../../cursor/identity";
import { supabaseConfigured } from "@/lib/server/supabase";
import { teamFixturePath } from "@/lib/server/team-fixture";
import { TEAM_HANDLE, safeSkinUrl } from "@/lib/team-validate";

const MAX_BYTES = 256 * 1024;
const LOCAL_DIRS = ["/workspace/qg-team-data/skins-ng", "/workspace/qg-team-data/skins"];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function image(bytes: Uint8Array<ArrayBuffer>): Response {
  return new Response(bytes, {
    headers: { "content-type": "image/png", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
  });
}

/** Every redirect hop must stay on an allowed host. */
async function download(start: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const signal = AbortSignal.timeout(6000);
  let url: string | null = start;
  for (let hop = 0; url && hop < 3; hop += 1) {
    const response: Response = await fetch(url, { signal, redirect: "manual", cache: "no-store" });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      url = location ? safeSkinUrl(new URL(location, url).href) : null;
      continue;
    }
    if (!response.ok || !response.body || Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) return null;
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(Buffer.concat(chunks));
    return PNG.every((value, i) => bytes[i] === value) ? bytes : null;
  }
  return null;
}

export async function GET(request: Request) {
  const fixture = teamFixturePath();
  if (supabaseConfigured() && !fixture) {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
  }

  const params = new URL(request.url).searchParams;
  const handle = params.get("handle") ?? "";
  const url = safeSkinUrl(params.get("url"));
  if (!TEAM_HANDLE.test(handle) || !url) return Response.json({ error: "payload_invalide" }, { status: 400 });

  if (fixture) {
    for (const dir of LOCAL_DIRS) {
      try {
        return image(new Uint8Array(await readFile(/*turbopackIgnore: true*/ `${dir}/${handle}.png`)));
      } catch {
        // Not cached locally: next folder, then the network.
      }
    }
  }

  const bytes = await download(url).catch(() => null);
  return bytes ? image(bytes) : Response.json({ error: "skin_indisponible" }, { status: 502 });
}
