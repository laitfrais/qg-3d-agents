import { requireIdentity } from "../../../../cursor/identity";
import { loadWorldSnapshot } from "@/lib/server/world";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const snapshot = await loadWorldSnapshot();
  if ("error" in snapshot) {
    return Response.json(snapshot, { status: 503, headers: { "cache-control": "private, no-store" } });
  }
  return Response.json(snapshot, { headers: { "cache-control": "private, no-store" } });
}
