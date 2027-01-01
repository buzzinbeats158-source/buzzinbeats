import Domains from "../branding/Domains";
import { getCurrentUser } from "@/lib/data/current-user";
import { requireFeature } from "@/lib/data/features";

export default async function DomainsPage({ searchParams }: { searchParams: Promise<{ domain?: string }> }) {
  await requireFeature("branding");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in required");
  return <Domains uid={user.id} message={(await searchParams).domain} />;
}
