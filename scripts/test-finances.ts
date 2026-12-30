import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getIdentity, type Identity } from "../cursor/identity";
import { financesUrlFor } from "../src/lib/server/finances";

const URL = "https://mes-finances.apps.grok.bot";
const failures: string[] = [];
let checks = 0;
function expect(name: string, ok: boolean) {
  checks += 1;
  if (!ok) failures.push(name);
}

const viewer = (fields: Record<string, unknown>) =>
  ({ verified: true, simulated: false, kind: "person", appVisibility: "private", ...fields }) as unknown as Identity;
const local = { QG_FINANCES_PREVIEW: "1" };

expect("propriétaire d'une app privée", financesUrlFor(viewer({}), {}) === URL);
expect("membre d'équipe", financesUrlFor(viewer({ appVisibility: "team", teamRole: "member" }), {}) === null);
expect("admin d'équipe", financesUrlFor(viewer({ appVisibility: "team", teamRole: "admin" }), {}) === null);
expect("clé ou bot", financesUrlFor(viewer({ kind: "key" }), {}) === null);
expect("non connecté", financesUrlFor({ verified: false, reason: "missing_header" }, local) === null);
expect("l'aperçu n'ouvre pas une vue d'équipe", financesUrlFor(viewer({ appVisibility: "team" }), local) === null);

const simulated = viewer({ simulated: true });
expect("viewer simulé sans aperçu", financesUrlFor(simulated, {}) === null);
expect("viewer simulé avec aperçu local", financesUrlFor(simulated, local) === URL);
expect("aperçu ignoré sur une app publiée", financesUrlFor(simulated, { ...local, CURSOR_APP_ID: "app" }) === null);
expect("aperçu ignoré sur Vercel", financesUrlFor(simulated, { ...local, VERCEL: "1" }) === null);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}
const holders = [...files("src"), ...files("public")].filter((path) => readFileSync(path, "utf8").includes("mes-finances"));
expect("URL dans le seul module serveur", holders.join() === join("src", "lib", "server", "finances.ts"));

async function main() {
  const forged = await getIdentity({ "x-cursor-identity-v2": "faux.jeton.signe" });
  expect("jeton forgé", financesUrlFor(forged, local) === null);

  if (failures.length) {
    console.error(`Échecs (${failures.length}/${checks}) :\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`finances : ${checks} vérifications OK`);
}

void main();
