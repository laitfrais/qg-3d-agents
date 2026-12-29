/** Règles du chat Léo <-> agents, partagées par le navigateur et le serveur. */

export const CHAT_BUCKET = "qg-chat";
export const CHAT_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const CHAT_MAX_ATTACHMENTS = 10;
export const CHAT_MAX_BODY = 4000;
/** Corps d'un message qui ne contient que des fichiers (leo_messages.body est obligatoire). */
export const ATTACHMENT_PLACEHOLDER = "[pièce jointe]";
export const SIGNED_URL_SECONDS = 300;

export type ThreadAttachment = {
  id: string;
  name: string;
  mime: string;
  size: number | null;
  durationMs: number | null;
  transcript: string | null;
  url: string;
};

export type ThreadMessage = {
  id: string;
  from: "leo" | "agent";
  body: string;
  createdAt: string;
  /** null : envoyé ; date : transmis. Toujours null pour les réponses d'agents. */
  deliveredAt: string | null;
  attachments: ThreadAttachment[];
};

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,80}$/;

/** Retire les paramètres (« ;codecs=opus ») ; tout type inconnu devient un flux binaire. */
export function cleanMime(value: unknown): string {
  const mime = typeof value === "string" ? value.split(";")[0].trim().toLowerCase() : "";
  return MIME.test(mime) ? mime : "application/octet-stream";
}

/** Nom affiché : sans chemin ni caractères de contrôle, 180 caractères max. */
export function cleanFileName(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const base = (raw.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/^\.+/, "")
    .trim();
  if (!base) return "fichier";
  if (base.length <= 180) return base;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && base.length - dot <= 16 ? base.slice(dot) : "";
  return base.slice(0, 180 - ext.length) + ext;
}

/** Nom sûr pour le chemin Storage (ASCII). */
export function storageName(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[._]+/, "");
  return ascii.slice(-100) || "fichier";
}

export function isImage(mime: string): boolean {
  return /^image\/(png|jpe?g|gif|webp|avif|svg\+xml|bmp)$/.test(mime);
}

/** Types ouverts dans le navigateur ; les autres sont téléchargés sous leur nom. */
export function isInline(mime: string): boolean {
  return isImage(mime) || mime.startsWith("audio/") || mime.startsWith("video/") || mime === "application/pdf";
}

export function formatSize(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Texte du message envoyé : la transcription vocale accompagne l'audio. */
export function composeBody(text: string, transcripts: string[]): string {
  const spoken = transcripts.map((item) => item.trim()).filter(Boolean);
  const parts = [text.trim()];
  if (spoken.length > 0) parts.push(`> Transcription vocale : ${spoken.join(" ")}`);
  return parts.filter(Boolean).join("\n\n").slice(0, CHAT_MAX_BODY);
}
