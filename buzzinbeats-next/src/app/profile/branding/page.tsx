import {Premium} from "@/components/Premium";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { requireFeature } from "@/lib/data/features";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

import Editor from "./Editor";
import { readBrand, validate, type Brand } from "@/lib/brand";

async function load() {
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in required");
  const db = await createClient();
  const { data, error } = await db
    .from("user_social_media")
    .select("id,platform,label,url,icon,is_enabled")
    .eq("user_id", user.id)
    .order("sort_order");
  if (error) throw error;
  return {
    ...readBrand(user, data),
    username: user.name,
    uid: user.id,
    accountPhoto: publicStorageUrl(user.profile_photo_path),
  };
}
async function save(input: Brand, images: FormData) {
  "use server";
  await requireFeature("branding");
  try {
    const db = await createClient();
    const brand = validate(input);
    const previous = await load();
    if (previous.revision !== brand.revision)
      return { error: "Profile changed elsewhere. Reload before saving." };

    for (const key of ["logo", "cover", "favicon"] as const) {
      const file = images.get(key);
      if (!file) {
        if (
          brand[key] &&
          brand[key] !== previous[key] &&
          !(key === "logo" && brand[key] === previous.accountPhoto)
        )
          throw Error("Use the image picker");
        continue;
      }
      if (
        !(file instanceof File) ||
        file.type !== "image/webp" ||
        file.size > 800000
      )
        throw Error("Invalid image");
      const width = key === "cover" ? 1200 : key === "favicon" ? 96 : 480;
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.toString("ascii", 8, 12) !== "WEBP")
        throw Error("Invalid file");
      const content = await resizeToWebp(
        bytes,
        width,
        key === "cover" ? 400 : width,
      );
      const path =
        "uploads/users/" +
        previous.uid +
        "/branding/" +
        crypto.randomUUID() +
        ".webp";
      brand[key] = publicStorageUrl(
        await uploadPublicObject(path, content, "image/webp"),
      )!;
    }
    const { error } = await db.rpc("save_brand", { payload: brand });
    if (error)
      return {
        error:
          error.code === "23505"
            ? "That profile already exists."
            : "Could not save branding. Check the database migration and permissions.",
      };
    revalidatePath("/", "layout");
    return { brand: await load() };
  } catch {
    return { error: "Could not save. Check your profile details." };
  }
}
import BrandUrl from "./BrandUrl";
import { price, purchase } from "@/lib/brand-url";
import { createAdminClient } from "@/lib/supabase/admin";

async function brandPanel(uid: number) {
  try {
    const [row, amount, pages] = await Promise.all([
      purchase(uid),
      price(),
      createAdminClient()
        .from("pages")
        .select("id,title,slug")
        .eq("user_id", uid)
        .eq("is_published", true)
        .eq("status", "active")
        .is("deleted_at", null),
    ]);
    if (pages.error) throw pages.error;
    return <BrandUrl now={Date.now()} {...row} prices={process.env.DOMAIN_ROUTING === "on" && process.env.VERIFIED_WILDCARD === "15bzz.com" ? amount : []} pages={pages.data} />;
  } catch {
    return <p>Brand URLs are temporarily unavailable.</p>;
  }
}
export default async function Page() {
  const initial = await load();
  return (
    <>
      {await brandPanel(initial.uid)}
      <Editor initial={initial} save={save} /><Premium branding />
    </>
  );
}
