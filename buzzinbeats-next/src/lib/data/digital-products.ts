"use server";
import { canUseModule } from "@/lib/data/modules";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireFeature } from "@/lib/data/features";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject, uploadPrivateObject, deletePrivateObject } from "@/lib/storage/r2";
import { normalizeDescriptionToHtml } from "@/lib/richtext";

export async function createDigitalProductAction(formData: FormData) {
  if (!await canUseModule("store")) throw Error("Store unavailable");
  await requireFeature("digital");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const pageId = Number(formData.get("page_id"));
  const title = String(formData.get("title") ?? "").trim();
  const description = normalizeDescriptionToHtml((formData.get("description") as string) || null) || null;
  const priceRaw = formData.get("price") as string;
  const price = priceRaw ? Number(priceRaw) : 0;
  if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid non-negative price.");
  const coverFile = formData.get("cover_image") as File | null;
  const file = formData.get("file") as File | null;

  if (!title || !file || file.size === 0) throw new Error("Title and file are required");

  const supabase = await createClient();

  let coverImagePath: string | null = null;
  if (coverFile && coverFile.size > 0) {
    const webpBuffer = await resizeToWebp(Buffer.from(await coverFile.arrayBuffer()), 1280, 720);
    coverImagePath = `digital-products/${crypto.randomUUID()}.webp`;
    await uploadPublicObject(coverImagePath, webpBuffer, "image/webp");
  }

  // Upload the purchasable file to the private R2 bucket (no public custom
  // domain — reachable only via presigned URLs after an access check).
  const objectKey = `digital-products/${crypto.randomUUID()}.${file.name.split(".").pop()}`;
  const fileBuffer = Buffer.from(await file.arrayBuffer());
  await uploadPrivateObject(objectKey, fileBuffer, file.type || "application/octet-stream");

  const { data: product, error } = await supabase.rpc("create_digital_product", {
    p_user_id: user.id,
    p_page_id: pageId,
    p_title: title,
    p_price: price,
    p_description: description,
  });
  if (error) {
    await deletePrivateObject(objectKey);
    throw new Error(error.message);
  }

  const {error:storageError}=await supabase
    .from("digital_products")
    .update({
      cover_image_path: coverImagePath,
      storage_provider: "r2",
      storage_bucket: process.env.R2_PRIVATE_BUCKET,
      storage_object_key: objectKey,
      original_file_name: file.name,
      mime_type: file.type,
      file_size: file.size,
    })
    .eq("id", product.id).select("id").single();
  if (storageError) {
    await supabase.from("digital_products").delete().eq("user_id",user.id).eq("id",product.id);
    await deletePrivateObject(objectKey);
    throw Error(storageError.message);
  }

  revalidatePath(`/dashboard/pages/${pageId}`);
  revalidatePath("/dashboard/digital-products");
}

export async function updateDigitalProductAction(formData: FormData) {
  if (!await canUseModule("store")) throw Error("Store unavailable");
  await requireFeature("digital");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const id = Number(formData.get("id"));
  const pageId = Number(formData.get("page_id"));
  const title = String(formData.get("title") ?? "").trim();
  const description = normalizeDescriptionToHtml((formData.get("description") as string) || null) || null;
  const priceRaw = formData.get("price") as string;
  const price = priceRaw ? Number(priceRaw) : 0;
  if (!Number.isFinite(price) || price < 0) throw new Error("Enter a valid non-negative price.");
  const coverFile = formData.get("cover_image") as File | null;
  const file = formData.get("file") as File | null; // optional — replaces the sold file

  if (!title) throw new Error("Title is required");

  const supabase = await createClient();
  const {data:owned}=await supabase.from("digital_products").select("id,page_id")
    .eq("user_id",user.id).eq("id",id).eq("page_id",pageId).is("deleted_at",null).maybeSingle();
  if (!owned) throw Error("Download is unavailable.");
  const update: Record<string, unknown> = { title, description, price, updated_at: new Date().toISOString() };

  if (coverFile && coverFile.size > 0) {
    const webpBuffer = await resizeToWebp(Buffer.from(await coverFile.arrayBuffer()), 1280, 720);
    const coverImagePath = `digital-products/${crypto.randomUUID()}.webp`;
    await uploadPublicObject(coverImagePath, webpBuffer, "image/webp");
    update.cover_image_path = coverImagePath;
  }

  let previousFile: {storage_object_key:string; storage_provider:string}|undefined;
  if (file && file.size > 0) {
    const { data: existing } = await supabase
      .from("digital_products")
      .select("storage_object_key, storage_provider")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    const objectKey = `digital-products/${crypto.randomUUID()}.${file.name.split(".").pop()}`;
    const fileBuffer = Buffer.from(await file.arrayBuffer());
    await uploadPrivateObject(objectKey, fileBuffer, file.type || "application/octet-stream");

    update.storage_provider = "r2";
    update.storage_bucket = process.env.R2_PRIVATE_BUCKET;
    update.storage_object_key = objectKey;
    update.original_file_name = file.name;
    update.mime_type = file.type;
    update.file_size = file.size;

    if (existing?.storage_object_key) previousFile=existing;
  }

  const { error } = await supabase.from("digital_products").update(update).eq("id", id).eq("user_id", user.id).select("id").single();
  if (error) {
    if (update.storage_object_key) await deletePrivateObject(String(update.storage_object_key));
    throw new Error(error.message);
  }
  if (previousFile) {
    const existing=previousFile;
      if (existing.storage_provider === "r2") {
        await deletePrivateObject(existing.storage_object_key);
      } else {
        await supabase.storage.from("digital-products").remove([existing.storage_object_key]);
      }
  }

  revalidatePath(`/dashboard/pages/${pageId}`);
  revalidatePath("/dashboard/digital-products");
}

export async function deleteDigitalProductAction(id: number, pageId: number) {
  if (!await canUseModule("store")) throw Error("Store unavailable");
  await requireFeature("digital");
  const user = await getCurrentUser();
  if (!user) throw new Error("Not authenticated");

  const supabase = await createClient();
  const { data: product } = await supabase
    .from("digital_products")
    .select("storage_object_key, storage_provider")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const {count,error:salesError}=await createAdminClient().from("digital_product_sales").select("id",{count:"exact",head:true}).eq("digital_product_id",id);
  if (salesError || count) throw Error("Keep the file available for existing orders. Hide the listing instead.");
  const { error } = await supabase.from("digital_products").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw new Error(error.message);

  if (product?.storage_object_key) {
    if (product.storage_provider === "r2") {
      await deletePrivateObject(product.storage_object_key);
    } else {
      await supabase.storage.from("digital-products").remove([product.storage_object_key]);
    }
  }

  revalidatePath(`/dashboard/pages/${pageId}`);
  revalidatePath("/dashboard/digital-products");
}
