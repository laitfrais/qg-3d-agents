export async function GET() {
  return Response.json(
    { buildId: process.env.QG_BUILD_ID ?? "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
