import { headers } from "next/headers";
import { getIdentity } from "../../cursor/identity";
import { QgApp } from "@/components/QgApp";
import { financesUrlFor } from "@/lib/server/finances";

export default async function Home() {
  // Reading headers renders the page per request, never cached for another viewer.
  const identity = await getIdentity(await headers());
  return <QgApp financesUrl={financesUrlFor(identity)} />;
}
