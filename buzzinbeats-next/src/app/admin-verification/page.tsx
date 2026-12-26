import { redirect } from "next/navigation";
import { getOwner } from "@/lib/data/admin";
import { createClient } from "@/lib/supabase/server";
import AuthShell from "@/components/AuthShell";
import Authenticator from "@/components/Authenticator";

export default async function VerifyOwner() {
  const base = "/manage-56buzzinbeats-qr-master-admin-page";
  if (!(await getOwner())) redirect(base + "/login");
  const client = await createClient();
  const { data, error } = await client.rpc("buzzin_owner_session");
  if (error) throw new Error("Unable to check owner session.");
  if (data === true) redirect(base + "/dashboard");
  return (
    <AuthShell heading="Admin verification" subheading="Use your authenticator app to continue.">
      <Authenticator destination={base + "/dashboard"} allowSetup />
    </AuthShell>
  );
}
