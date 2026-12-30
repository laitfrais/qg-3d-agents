/*
 * Validation de `team_sync`. Sans aucun import : la fonction Edge `ingest`
 * (Deno) et l'application (via src/lib/team-validate.ts) partagent ce fichier.
 */

export const TEAM_PROJECTS = ["paladium-java", "paladium-bedrock", "ng-bedrock"] as const;
export const TEAM_ROOMS = ["palajava", "bedrock", "recube"] as const;
export const TEAM_SKIN_HOSTS = ["skins.nationsglory.fr", "textures.minecraft.net"] as const;
export const TEAM_MAX_MEMBERS = 40;

export type TeamRow = {
  handle: string;
  first_name: string | null;
  project: (typeof TEAM_PROJECTS)[number];
  room_id: (typeof TEAM_ROOMS)[number];
  role: string | null;
  skin_url: string | null;
  skin_model: "classic" | "slim";
  current_work: string;
  notion_url: string | null;
  absent: boolean;
  sort_order: number;
};

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const MEMBER_KEYS = new Set([
  "handle",
  "first_name",
  "project",
  "room_id",
  "role",
  "skin_url",
  "skin_model",
  "current_work",
  "notion_url",
  "absent",
  "sort_order",
]);

export const TEAM_HANDLE = /^[A-Za-z0-9_]{1,40}$/;

// Rien de personnel dans un texte libre : coordonnées, banque, secrets, motif d'absence.
const SENSITIVE = [
  /[^\s@]+@[^\s@]+\.[a-z]{2,}/i,
  /(?:\+33|\b0)\s?[1-9](?:[ .-]?\d{2}){4}\b/,
  /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\b(?:iban|rib|bic|mot de passe|password|salaire)\b/i,
  /\b(?:maladie|malade|arrêt de travail|hospitalis\w*|médecin|congé maternité|congé paternité|deuil)\b/i,
];

function text(value: unknown, max: number): Checked<string> {
  if (value == null) return { ok: true, value: "" };
  if (typeof value !== "string") return { ok: false, error: "texte_invalide" };
  const clean = value.replace(/\s+/g, " ").trim();
  if ([...clean].length > max) return { ok: false, error: "texte_trop_long" };
  if (SENSITIVE.some((pattern) => pattern.test(clean))) return { ok: false, error: "donnee_sensible" };
  return { ok: true, value: clean };
}

function url(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
    // La forme normalisée est celle qui est stockée : elle doit tenir aussi.
    return parsed.href.length <= 300 ? parsed : null;
  } catch {
    return null;
  }
}

/** Adresse de skin autorisée, normalisée ; `null` sinon. */
export function safeSkinUrl(value: unknown): string | null {
  const parsed = url(value);
  if (!parsed || !(TEAM_SKIN_HOSTS as readonly string[]).includes(parsed.hostname)) return null;
  return parsed.href;
}

/** Lien Notion https, normalisé ; `null` sinon. */
export function safeNotionUrl(value: unknown): string | null {
  const parsed = url(value);
  if (!parsed || !/(^|\.)notion\.(so|com|site)$/.test(parsed.hostname)) return null;
  return parsed.href;
}

function parseMember(value: unknown, index: number): Checked<TeamRow> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "element_invalide" };
  const item = value as Record<string, unknown>;
  // Liste blanche : tout autre champ (motif, e-mail, identifiants…) fait refuser l'envoi.
  if (Object.keys(item).some((key) => !MEMBER_KEYS.has(key))) return { ok: false, error: "champ_interdit" };

  const handle = typeof item.handle === "string" ? item.handle : "";
  if (!TEAM_HANDLE.test(handle)) return { ok: false, error: "pseudo_invalide" };
  const project = TEAM_PROJECTS.find((id) => id === item.project);
  if (!project) return { ok: false, error: "projet_invalide" };
  const room = TEAM_ROOMS.find((id) => id === item.room_id);
  if (!room) return { ok: false, error: "salle_invalide" };

  const firstName = text(item.first_name, 40);
  if (!firstName.ok) return firstName;
  const role = text(item.role, 60);
  if (!role.ok) return role;
  const work = text(item.current_work, 140);
  if (!work.ok) return work;

  const hasSkin = item.skin_url != null && item.skin_url !== "";
  const skin = hasSkin ? safeSkinUrl(item.skin_url) : null;
  if (hasSkin && !skin) return { ok: false, error: "skin_invalide" };
  const hasNotion = item.notion_url != null && item.notion_url !== "";
  const notion = hasNotion ? safeNotionUrl(item.notion_url) : null;
  if (hasNotion && !notion) return { ok: false, error: "lien_invalide" };

  const model = item.skin_model ?? "classic";
  if (model !== "classic" && model !== "slim") return { ok: false, error: "modele_invalide" };
  const absent = item.absent ?? false;
  if (typeof absent !== "boolean") return { ok: false, error: "absence_invalide" };
  const order = item.sort_order ?? index;
  if (typeof order !== "number" || !Number.isInteger(order) || order < 0 || order > 10_000) {
    return { ok: false, error: "ordre_invalide" };
  }

  return {
    ok: true,
    value: {
      handle,
      first_name: firstName.value || null,
      project,
      room_id: room,
      role: role.value || null,
      skin_url: skin,
      skin_model: model,
      current_work: work.value,
      notion_url: notion,
      absent,
      sort_order: order,
    },
  };
}

/** La liste est complète : ce qui n'y figure pas sera supprimé. Vide refusée. */
export function validateTeamSync(body: unknown): Checked<TeamRow[]> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "payload_invalide" };
  const record = body as Record<string, unknown>;
  if (record.type !== "team_sync") return { ok: false, error: "type_invalide" };
  if (Object.keys(record).some((key) => key !== "type" && key !== "members")) return { ok: false, error: "champ_interdit" };
  const members = record.members;
  if (!Array.isArray(members) || members.length === 0 || members.length > TEAM_MAX_MEMBERS) {
    return { ok: false, error: "liste_invalide" };
  }
  const rows: TeamRow[] = [];
  const seen = new Set<string>();
  for (const [index, member] of members.entries()) {
    const parsed = parseMember(member, index);
    if (!parsed.ok) return parsed;
    const key = `${parsed.value.handle}::${parsed.value.project}`;
    if (seen.has(key)) return { ok: false, error: "doublon" };
    seen.add(key);
    rows.push(parsed.value);
  }
  return { ok: true, value: rows };
}
