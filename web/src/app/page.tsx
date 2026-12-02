import { DEMO_ACCOUNTS, getAuthenticatedUser } from "@/lib/auth";
import { getPublicConfigInfo } from "@/lib/config";
import { InboxClient } from "@/components/InboxClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const auth = await getAuthenticatedUser();
  const config = getPublicConfigInfo();

  return (
    <InboxClient
      initialUser={auth?.user ?? null}
      initialConfig={config}
      demoAccounts={config.storageMode === "demo" ? [...DEMO_ACCOUNTS] : []}
    />
  );
}
