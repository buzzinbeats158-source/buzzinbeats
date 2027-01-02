"use client";

import { useRouter } from "next/navigation";
import ProductForm from "@/components/ProductForm";
import RedirectLinkForm from "@/components/RedirectLinkForm";
import { updateProductAction } from "@/lib/data/products";
import { updateRedirectLinkAction } from "@/lib/data/redirect-links";

type Country = { id: number; name: string; code: string; currency_code: string | null; currency_symbol: string | null };

export default function ManageItemForms({ kind, item, pageId, countries, stores, defaultShowPrice }: {
  kind: "product" | "link";
  item: Parameters<typeof ProductForm>[0]["editing"] | Parameters<typeof RedirectLinkForm>[0]["editing"];
  pageId: number;
  countries: Country[];
  stores: { name: string }[];
  defaultShowPrice: boolean;
}) {
  const router = useRouter();
  if (kind === "product") return <ProductForm pageId={pageId} countries={countries} userStores={stores} defaultShowPrice={defaultShowPrice} editing={item as Parameters<typeof ProductForm>[0]["editing"]} createAction={async () => {}} updateAction={updateProductAction} onCancelEdit={() => router.refresh()} />;
  return <RedirectLinkForm pageId={pageId} editing={item as Parameters<typeof RedirectLinkForm>[0]["editing"]} onCancelEdit={() => router.refresh()} createAction={async () => {}} updateAction={updateRedirectLinkAction} />;
}
