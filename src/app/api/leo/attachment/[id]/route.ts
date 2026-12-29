import { CHAT_BUCKET, SIGNED_URL_SECONDS, isInline } from "@/lib/chat";
import { UUID, chatContext } from "@/lib/server/chat";

/** Vérifie l'identité puis redirige vers une URL signée de 5 minutes. ?download=1 force le téléchargement. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await chatContext(request);
  if (context instanceof Response) return context;
  const { id } = await params;
  if (context === "demo" || !UUID.test(id)) return Response.json({ error: "introuvable" }, { status: 404 });

  const { supabase, worldId } = context;
  const { data: row } = await supabase
    .from("chat_attachments")
    .select("storage_path, file_name, mime")
    .eq("id", id)
    .eq("world_id", worldId)
    .maybeSingle();
  if (!row) return Response.json({ error: "introuvable" }, { status: 404 });

  const download = new URL(request.url).searchParams.has("download") || !isInline(String(row.mime));
  const { data, error } = await supabase.storage
    .from(CHAT_BUCKET)
    .createSignedUrl(String(row.storage_path), SIGNED_URL_SECONDS, download ? { download: String(row.file_name) } : undefined);
  if (error || !data) return Response.json({ error: "introuvable" }, { status: 404 });

  return new Response(null, {
    status: 302,
    // Le navigateur réutilise la redirection tant que l'URL signée reste valable.
    headers: { location: data.signedUrl, "cache-control": `private, max-age=${SIGNED_URL_SECONDS - 60}` },
  });
}
