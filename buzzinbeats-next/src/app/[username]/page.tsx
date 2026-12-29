import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import PublicPage from "./[slug]/page";
export default async function Creator({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const db = createAdminClient();
  const { data: owner } = await db
    .from("creator_addresses")
    .select("user_id")
    .eq("username", (await params).username)
    .single();
  if (!owner) notFound();
  const { data: p } = await db
    .from("pages")
    .select("public_username,slug")
    .eq("user_id", owner.user_id)
    .in("workspace", ["links", "direct"])
    .eq("is_published", true)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("id")
    .limit(1)
    .maybeSingle();
  if (!p) notFound();
  return PublicPage({
    params: Promise.resolve({
      username: encodeURIComponent(p.public_username),
      slug: encodeURIComponent(p.slug),
    }),
  });
}
