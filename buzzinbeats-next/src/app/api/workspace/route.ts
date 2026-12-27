import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { canUseModule } from "@/lib/data/modules";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null, {status:403});
  const user = await getCurrentUser();
  if (!user) return new Response(null, {status:401});
  const workspace = await request.text();
  if (!["links","store"].includes(workspace)) return new Response(null, {status:400});
  if (!(await canUseModule(workspace as "links" | "store"))) return new Response(null, {status:403});
  const client = await createClient();
  const {error} = await client.from("users").update({last_workspace:workspace}).eq("id", user.id).select("id").single();
  return new Response(null, {status:error ? 500 : 204});
}
