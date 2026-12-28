import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export async function creationUsername(user: { name: string; id: number }) {
  const { data, error } = await createAdminClient().rpc("page_address_username", {
    account_name: user.name,
    account_id: user.id,
  });
  // Rolling deployments keep the preview in sync with the old trigger until
  // the migration is installed and the PostgREST schema cache is refreshed.
  if (error?.code === "PGRST202") return user.name;
  if (error || typeof data !== "string" || !data) throw new Error("Could not load your page address");
  return data;
}
