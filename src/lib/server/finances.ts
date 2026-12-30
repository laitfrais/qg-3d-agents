/**
 * Link to Léo's personal finance app. Server only: the URL must stay out of the
 * client bundle and reaches the browser only through the owner's page render.
 */
import type { Identity } from "../../../cursor/identity";

const FINANCES_URL = "https://mes-finances.apps.grok.bot";

type Env = Record<string, string | undefined>;

/**
 * The app has no owner field: Léo is the only viewer of a private app, so a
 * signed-in person on a private app is Léo. Team viewers, keys and bots get
 * null. A local dev server's simulated viewer needs QG_FINANCES_PREVIEW=1.
 */
export function financesUrlFor(identity: Identity, env: Env = process.env): string | null {
  if (!identity.verified || identity.kind !== "person") return null;
  if (identity.simulated) {
    // Same published-app markers as cursor/identity.ts.
    const published = Boolean(env.CURSOR_APP_ID?.trim() || env.VERCEL?.trim());
    return !published && env.QG_FINANCES_PREVIEW === "1" ? FINANCES_URL : null;
  }
  return identity.appVisibility === "private" ? FINANCES_URL : null;
}
