import { creationUsername } from "@/lib/data/page-address";
import { createPageAction } from "@/lib/data/pages";
import { getCurrentUser } from "@/lib/data/current-user";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug || slug.length > 100 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return Response.json({ available: false });
  let username: string;
  try {
    username = await creationUsername(user);
  } catch {
    return Response.json({ message: "Availability check failed" }, { status: 503 });
  }
  const { data, error } = await createAdminClient()
    .from("page_addresses")
    .select("slug")
    .eq("public_username", username)
    .eq("slug", slug)
    .maybeSingle();
  if (error) return Response.json({ message: "Availability check failed" }, { status: 503 });
  return Response.json({ available: !data });
}

export async function POST(request: Request) {
  try {
    const form=await request.formData();
    const host=String(form.get("domain")||"");
    if(host && host!=="standard"){
      const {account,activeHosts}=await import("@/lib/premium/service");
      if(!activeHosts(await account()).some(d=>d.host===host))throw Error("Choose an active domain.");
    }
    const page = await createPageAction(form);
    if(host) await createAdminClient().from("page_domain_choices").insert({page_id:page.id,host});
    return Response.json({
      success: true,
      page_id: page.id,
      page_number: page.page_number,
      title: page.title,
      slug: page.slug,
      is_published: page.is_published,
      redirect_url: `/dashboard/pages/${page.id}`,
    });
  } catch (error) {
    return Response.json(
      { success: false, message: error instanceof Error ? error.message : "Creation failed" },
      { status: 422 },
    );
  }
}
