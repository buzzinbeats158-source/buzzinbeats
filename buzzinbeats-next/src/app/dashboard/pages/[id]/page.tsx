import { customerFeatures, requireFeature } from "@/lib/data/features";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { createProductAction, deleteProductAction, updateProductAction } from "@/lib/data/products";
import { createRedirectLinkAction, deleteRedirectLinkAction, updateRedirectLinkAction } from "@/lib/data/redirect-links";
import {
  createDigitalProductAction,
  deleteDigitalProductAction,
  updateDigitalProductAction,
} from "@/lib/data/digital-products";
import { normalizeDescriptionToHtml } from "@/lib/richtext";
import PageHeaderCard from "@/components/PageHeaderCard";
import PageContentManager from "@/components/PageContentManager";
import { publicPageUrl } from "@/lib/public-page-url";

export default async function PageDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pageId = Number(id);
  const flags = await customerFeatures();
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const supabase = await createClient();

  const { data: page } = await supabase
    .from("pages")
    .select("*")
    .eq("id", pageId)
    .eq("user_id", user!.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!page) notFound();

  const [{ data: products }, { data: redirectLinks }, { data: digitalProducts }, { data: countries }, { data: userStores }] =
    await Promise.all([
      supabase.from("products").select("*").eq("page_id", pageId).order("serial_number"),
      supabase.from("redirect_links").select("*").eq("page_id", pageId).is("deleted_at", null).order("serial_number"),
      supabase.from("digital_products").select("*").eq("page_id", pageId).is("deleted_at", null).order("serial_number"),
      supabase.from("countries").select("id, name, code, currency_code, currency_symbol").order("name"),
      supabase.from("user_stores").select("name").eq("user_id", user!.id).eq("is_active", true),
    ]);

  const { data: library } = flags.products
    ? await supabase
        .from("products")
        .select("id,title,description,starting_price,show_price,primary_country_id,image_path,link,store_platform")
        .eq("user_id", user.id)
        .neq("page_id", pageId)
        .order("created_at", { ascending: false })
    : { data: [] };

  const publicUrl = publicPageUrl(page, process.env.NEXT_PUBLIC_SITE_URL ?? "");

  const normalizedProducts = (products ?? []).map((product) => ({
    ...product,
    description: normalizeDescriptionToHtml(product.description),
  }));
  const normalizedRedirectLinks = (redirectLinks ?? []).map((link) => ({
    ...link,
    description: normalizeDescriptionToHtml(link.description),
  }));
  const normalizedDigitalProducts = (digitalProducts ?? []).map((product) => ({
    id: product.id,
    title: product.title,
    price: product.price,
    created_at: product.created_at,
    currency_symbol: product.currency_symbol,
    delivery_note: product.delivery_note,
    original_file_name: product.original_file_name,
    cover_image_path: product.cover_image_path,
    status: product.status,
    description: normalizeDescriptionToHtml(product.description),
  }));

  async function createProduct(formData: FormData) {
    "use server";
    await createProductAction(formData);
    revalidatePath(`/dashboard/pages/${pageId}`);
  }
  async function updateProduct(formData: FormData) {
    "use server";
    await updateProductAction(formData);
    revalidatePath(`/dashboard/pages/${pageId}`);
  }
  async function deleteProduct(productId: number) {
    "use server";
    await deleteProductAction(productId);
    revalidatePath(`/dashboard/pages/${pageId}`);
  }
  async function createRedirectLink(formData: FormData) {
    "use server";
    await createRedirectLinkAction(formData);
  }
  async function updateRedirectLink(formData: FormData) {
    "use server";
    await updateRedirectLinkAction(formData);
  }
  async function deleteRedirectLink(linkId: number) {
    "use server";
    await deleteRedirectLinkAction(linkId, pageId);
  }
  async function createDigitalProduct(formData: FormData) {
    "use server";
    await createDigitalProductAction(formData);
  }
  async function updateDigitalProduct(formData: FormData) {
    "use server";
    await updateDigitalProductAction(formData);
  }
  async function deleteDigitalProduct(productId: number) {
    "use server";
    await deleteDigitalProductAction(productId, pageId);
  }

  async function saveLayout(layout: import("@/lib/page-layout").Layout) {
    "use server";
    await requireFeature("pages");
    if (
      !["Vertical", "Grid", "Mixed"].includes(layout.mode) ||
      [layout.order, layout.hidden, layout.compact, layout.wide].some(
        (values) =>
          !Array.isArray(values) || values.some((value) => typeof value !== "string" || !/^[012]-[0-9]+$/.test(value)),
      )
    )
      throw new Error("Invalid layout");
    const owner = await getCurrentUser();
    if (!owner) throw new Error("Sign in required");
    const client = await createClient();
    const { error } = await client
      .from("pages")
      .update({
        content_layout: {
          mode: layout.mode,
          order: layout.order,
          hidden: layout.hidden,
          compact: layout.compact,
          wide: layout.wide,
        },
      })
      .eq("id", pageId)
      .eq("user_id", owner.id)
      .is("deleted_at", null)
      .select("id")
      .single();
    if (error) throw new Error("Layout could not be saved");
    revalidatePath(`/dashboard/pages/${pageId}`);
  }

  return (
    <div className="mx-auto max-w-7xl">
      <Link
        href="/dashboard/pages"
        className="mb-2 inline-flex items-center gap-1 text-sm font-bold text-slate-500 hover:text-primary"
      >
        <span className="material-symbols-outlined text-sm">arrow_back</span>
        My Pages
      </Link>

      <PageHeaderCard flags={flags} page={page} publicUrl={publicUrl} />

      {(flags.products || flags.digital || flags.redirects) && (
        <PageContentManager
          key={[flags.products, flags.redirects, flags.digital].join(":")}
          flags={flags}
          pageId={pageId}
          library={library ?? []}
          initialLayout={page.content_layout}
          saveLayout={saveLayout}
          pageTitle={page.title}
          pageDescription={page.description}
          hasAmazonStoreId={!!user!.amazon_store_id}
          countries={countries ?? []}
          userStores={flags.store ? (userStores ?? []) : []}
          defaultShowPrice={user!.show_price_pref ?? true}
          products={flags.products ? normalizedProducts : []}
          redirectLinks={flags.redirects ? normalizedRedirectLinks : []}
          digitalProducts={flags.digital ? normalizedDigitalProducts : []}
          createProduct={createProduct}
          updateProduct={updateProduct}
          deleteProduct={deleteProduct}
          createRedirectLink={createRedirectLink}
          updateRedirectLink={updateRedirectLink}
          deleteRedirectLink={deleteRedirectLink}
          createDigitalProduct={createDigitalProduct}
          updateDigitalProduct={updateDigitalProduct}
          deleteDigitalProduct={deleteDigitalProduct}
        />
      )}
    </div>
  );
}
