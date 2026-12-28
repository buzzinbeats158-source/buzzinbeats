import { NextResponse } from "next/server";
import { availableProductSlots } from "@/lib/data/products";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { connect } from "@/lib/amazon";

/**
 * Mirrors Laravel ProductController::autoStore(): dedup ASINs, cap at
 * min(10, slotsAvailable), validate format (exactly 10 alphanumeric
 * chars), fetch each from Amazon PA-API, create the product via the
 * atomic RPC. Per-ASIN failures don't abort the batch — same
 * partial-success behavior as the original.
 *
 * Amazon's product image is NOT downloaded/re-uploaded — Amazon's CDN
 * URLs for a given ASIN are stable/long-lived, so the external URL is
 * stored directly (publicStorageUrl() passes absolute URLs through
 * unchanged). This avoids duplicating bandwidth/storage for images
 * Amazon already serves reliably.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user)
    return NextResponse.json(
      { success: false, error: "Not authenticated" },
      { status: 401 },
    );

  const body = await request.json();
  const submittedAsins: string[] = Array.isArray(body.asins)
    ? body.asins.slice(0, 10)
    : [];

  const supabase = await createClient();
  let slotsAvailable: number;
  try {
    slotsAvailable = await availableProductSlots(Number(id), true);
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Import unavailable",
      },
      { status: 403 },
    );
  }
  if (!slotsAvailable)
    return NextResponse.json(
      {
        success: false,
        error: "Product limit reached. Upgrade your plan or remove an item.",
      },
      { status: 403 },
    );
  const getItemInfo = await connect(user.id, submittedAsins.length || 1).catch(
    () => null,
  );
  if (!getItemInfo) {
    return NextResponse.json(
      {
        success: false,
        error: "Check your Amazon connection or retry in a minute.",
      },
      { status: 422 },
    );
  }

  const resolved = await Promise.all(
    submittedAsins.map(async (input) => {
      if (typeof input !== "string") return "";
      if (/^[a-z0-9]{10}$/i.test(input)) return input;
      try {
        let url = new URL(input);
        if (
          url.protocol !== "https:" ||
          url.port ||
          url.username ||
          url.password
        )
          return "invalid";
        if (["amzn.to", "amzn.in", "a.co"].includes(url.hostname)) {
          const response = await fetch(url, {
            method: "HEAD",
            redirect: "manual",
            signal: AbortSignal.timeout(5000),
          });
          url = new URL(response.headers.get("location") ?? "");
        }
        if (
          url.protocol === "https:" &&
          /^(www[.]|m[.])?amazon[.]in$/.test(url.hostname)
        )
          return (
            url.pathname.match(
              /\/(?:dp|gp\/product|gp\/aw\/d)\/([a-z0-9]{10})(?:\/|$)/i,
            )?.[1] ?? "invalid"
          );
      } catch {
        return "invalid";
      }
      return "invalid";
    }),
  );
  const cleaned = resolved
    .map((a) => String(a).trim().toUpperCase())
    .filter(Boolean);
  const uniqueAsins = Array.from(new Set(cleaned));
  const duplicateSkippedCount = cleaned.length - uniqueAsins.length;

  const allowedToFetch = Math.min(10, slotsAvailable);
  const limitedAsins = uniqueAsins.slice(0, allowedToFetch);
  const limitSkippedCount = uniqueAsins.length - limitedAsins.length;

  const asinPattern = /^[A-Z0-9]{10}$/;
  const validAsins = limitedAsins.filter((a) => asinPattern.test(a));
  const invalidAsins = limitedAsins.filter((a) => !asinPattern.test(a));

  if (validAsins.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Please provide at least one valid ASIN (exactly 10 letters/numbers).",
      },
      { status: 422 },
    );
  }

  const createdProducts = [];
  const failedAsins: string[] = [];

  for (const asin of validAsins) {
    const { data: amazonData, error: amazonError } = await getItemInfo(asin);

    if (!amazonData) {
      failedAsins.push(`${asin}${amazonError ? ` (${amazonError})` : ""}`);
      continue;
    }

    if (body.preview === true) {
      createdProducts.push({
        ...amazonData,
        id: 0,
        title: amazonData.title || "Amazon Product",
        asin,
      });
      continue;
    }
    const imagePath = amazonData.image || null;

    const affiliateLink = amazonData.destination;

    const { data: product, error } = await supabase.rpc("create_product", {
      p_user_id: user.id,
      p_page_id: Number(id),
      p_title: (amazonData.title || "Amazon Product").slice(0, 50),
      p_link: JSON.stringify([affiliateLink]),
      p_image_path: imagePath ?? "",
      p_description: (amazonData.description || "").slice(0, 200),
      p_starting_price: amazonData.price,
      p_currency_code: amazonData.currency,
      p_currency_symbol:
        amazonData.currency === "INR" ? "₹" : amazonData.currency,
    });

    if (error || !product) {
      failedAsins.push(`${asin} (${error?.message ?? "failed to save"})`);
      continue;
    }

    const { error: detailsError } = await supabase
      .from("products")
      .update({
        action_text:
          String(body.actionText ?? "")
            .trim()
            .slice(0, 50) || null,
        store_platform: JSON.stringify(["Amazon"]),
        show_price: user.show_price_pref ?? true,
      })
      .eq("id", product.id);

    if (detailsError)
      failedAsins.push(
        asin + " (created, edit to retry saving button and store details)",
      );
    createdProducts.push({ id: product.id, title: product.title, asin });
  }

  return NextResponse.json({
    success: true,
    created: body.preview ? [] : createdProducts,
    preview: body.preview ? createdProducts : [],
    failedAsins,
    invalidAsins,
    duplicateSkippedCount,
    limitSkippedCount,
  });
}
