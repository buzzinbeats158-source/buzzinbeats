import { stagingSubdomains } from "@/lib/staging";
import {
  brandProfiles,
  brandDomainOptions,
  validatedBrandDomain,
} from "@/lib/data/brand-profiles";
import { customerFeatures } from "@/lib/data/features";
import { creationUsername } from "@/lib/data/page-address";
import { createPageAction } from "@/lib/data/pages";
import { getCurrentUser } from "@/lib/data/current-user";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const params = new URL(request.url).searchParams;
  if (params.has("brand-options")) {
    const flags = await customerFeatures();
    if (user.is_blocked || !flags.branding)
      return Response.json({ brands: [], domains: [] });
    const [profiles, domains, { data: preference }] = await Promise.all([
      brandProfiles(user.id),
      brandDomainOptions(user.id),
      createAdminClient()
        .from("creation_brand_preferences")
        .select("brand_id")
        .eq("user_id", user.id)
        .maybeSingle()
        .throwOnError(),
    ]);
    return Response.json(
      {
        savedBrand: preference ? preference.brand_id || "" : null,
        defaultBrand: profiles.find((p) => p.isDefault)?.id,
        brands: profiles.map(({ id, brand }) => ({
          id,
          name: brand.name || "Brand",
        })),
        domains,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const slug = params.get("slug");
  if (!slug || slug.length > 100 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return Response.json({ available: false });
  let username: string;
  try {
    username = await creationUsername(user);
  } catch {
    return Response.json(
      { message: "Availability check failed" },
      { status: 503 },
    );
  }
  const { data, error } = await createAdminClient()
    .from("page_addresses")
    .select("slug")
    .eq("public_username", username)
    .eq("slug", slug)
    .maybeSingle();
  if (error)
    return Response.json(
      { message: "Availability check failed" },
      { status: 503 },
    );
  const host = params.get("host");
  if (host) {
    const premium = host.includes(".");
    if (
      !(await brandDomainOptions(user.id)).some(
        (d) => d.name === host && d.brand_id,
      ) ||
      "admin api auth dashboard login logout profile product redirect-link register webhooks"
        .split(" ")
        .includes(slug)
    )
      return Response.json({ available: false });
    const reservation = await createAdminClient()
      .from(premium ? "creator_domain_paths" : "brand_domain_paths")
      .select("page_id")
      .eq(premium ? "host" : "domain_name", host)
      .eq("path", slug)
      .maybeSingle()
      .throwOnError();
    if (reservation.data) return Response.json({ available: false });
  }
  return Response.json({ available: !data });
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const host = String(form.get("domain") || "");
    if (host && (form.has("brand") || form.has("brandDomain")))
      throw Error("Choose a single public domain.");
    if (host && host !== "standard") {
      const { account, activeHosts } = await import("@/lib/premium/service");
      if (
        !activeHosts(await account()).some(
          (d) => d.host === host && !d.brand_id,
        )
      )
        throw Error("Choose an active domain.");
    }
    const page = await createPageAction(form);
    if (host)
      await createAdminClient()
        .from("page_domain_choices")
        .insert({ page_id: page.id, host });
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
      {
        success: false,
        message: error instanceof Error ? error.message : "Creation failed",
      },
      { status: 422 },
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.is_blocked)
    return Response.json({ error: "Sign in required." }, { status: 401 });
  if (!(await customerFeatures()).branding)
    return Response.json({ error: "Branding unavailable." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids = body?.ids;
  const brand = body?.brand;
  let domain = body?.domain;
  const followPrimary = domain === "primary";
  const preserve = domain === "keep";
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 100 ||
    ids.some((id) => !Number.isSafeInteger(id) || id < 1) ||
    new Set(ids).size !== ids.length ||
    typeof brand !== "string" ||
    (brand && !/^[0-9a-f-]{36}$/.test(brand)) ||
    (domain !== null && typeof domain !== "string")
  )
    return Response.json({ error: "Invalid assignment." }, { status: 422 });
  const db = createAdminClient();
  try {
    domain = preserve
      ? null
      : await validatedBrandDomain(user.id, brand, domain ?? "");
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Domain unavailable." },
      { status: 409 },
    );
  }
  if (
    followPrimary &&
    (!domain || (!body.preview && body.expectedDomain !== domain))
  )
    return Response.json(
      {
        error:
          "Primary domain changed or unavailable. Review again or keep your current addresses.",
      },
      { status: 409 },
    );
  if (!body.preview) {
    const { error } = preserve
      ? await db.rpc("manage_identity", {
          owner_id: user.id,
          operation: "assign",
          ids,
          destination: brand || null,
        })
      : await db.rpc("assign_brand_pages", {
          owner_id: user.id,
          ids,
          selected_brand: brand || null,
          domain,
          follow_primary: followPrimary,
        });
    return error
      ? Response.json(
          {
            error: ["23505", "23514"].includes(error.code)
              ? error.message
              : "Could not assign all selected pages.",
          },
          { status: 409 },
        )
      : Response.json({ success: true });
  }
  const premium = domain?.includes(".");
  const [profiles, { data: pages }, { data: paths }] = await Promise.all([
    brandProfiles(user.id),
    db
      .from("pages")
      .select("id,slug,title,public_username,public_origin")
      .eq("user_id", user.id)
      .in("id", ids)
      .in("workspace", ["links", "direct"])
      .is("deleted_at", null),
    domain
      ? db
          .from(premium ? "creator_domain_paths" : "brand_domain_paths")
          .select("page_id,path")
          .eq("user_id", user.id)
          .eq(premium ? "host" : "domain_name", domain)
      : { data: [] },
  ]);
  if (
    (brand && !profiles.some((profile) => profile.id === brand)) ||
    pages?.length !== ids.length ||
    paths === null
  )
    return Response.json(
      { error: "One or more selections are unavailable." },
      { status: 409 },
    );
  const { brandedHostname, paidSubdomainUrl, publicPageUrl } =
    await import("@/lib/public-page-url");
  return Response.json({
    expectedDomain: domain,
    pages: pages.map((page) => ({
      title: page.title,
      url: preserve
        ? "Keep current address"
        : domain
          ? premium
            ? "https://" +
              brandedHostname(domain) +
              "/" +
              encodeURIComponent(page.slug)
            : paidSubdomainUrl(domain, page.slug, stagingSubdomains)
          : publicPageUrl(page),
      conflict: Boolean(
        domain &&
        (!/^[a-z0-9][a-z0-9-]*$/.test(page.slug) ||
          [
            "admin",
            "api",
            "auth",
            "dashboard",
            "login",
            "logout",
            "profile",
            "product",
            "redirect-link",
            "register",
            "webhooks",
          ].includes(page.slug) ||
          pages.some(
            (other) => other.id !== page.id && other.slug === page.slug,
          ) ||
          paths.some(
            (path) => path.path === page.slug && path.page_id !== page.id,
          )),
      ),
    })),
  });
}
