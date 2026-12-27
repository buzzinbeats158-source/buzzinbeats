"use server";
import {revalidatePath} from "next/cache";
import {createAdminClient} from "@/lib/supabase/admin";
import {seller} from "./catalogue";
import {uploadPublicObject, deletePublicObject, uploadPrivateObject, deletePrivateObject} from "@/lib/storage/r2";
import {resizeToWebp} from "@/lib/image";

function money(value:string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) throw Error("Enter an amount with at most two decimal places.");
  const minor=Math.round(Number(value)*100);
  if (minor>2147483647) throw Error("Amount too large");
  return minor;
}

export async function saveItem(form:FormData) {
  const user=await seller();
  const db=createAdminClient();
  const field=(key:string)=>String(form.get(key)??"").trim();
  const id=field("id");
  const kind=field("kind");
  if (!["physical","service","course","download"].includes(kind)) throw Error("Invalid product type");
  const physical=kind==="physical";
  let title=field("title");
  let price=money(field("price")||"0");
  const download=kind==="download" && field("download") ? Number(field("download")) : null;
  if (kind==="download" && download!==null) {
    if(!Number.isSafeInteger(download) || download<=0) throw Error("Invalid download");
    const {data}=await db.from("digital_products").select("id,title,price,storage_object_key,pages!inner(workspace)")
      .eq("user_id",user.id).eq("id",download).eq("pages.workspace","store").is("deleted_at",null).single();
    if (!data?.storage_object_key || id) throw Error("Choose a store download you own.");
    title=data.title;
    price=money(String(data.price));
  }
  if (kind==="download" && download && (field("title") || (form.get("download_file") as File|null)?.size))
    throw Error("Choose an existing file or upload a new file.");
  if (kind==="download" && id && (!title || title.length>120)) throw Error("Enter a download name.");
  const stock=field("stock") && kind!=="download" ? Number(field("stock")) : null;
  if (stock!==null && (!Number.isSafeInteger(stock)||stock<0)) throw Error("Invalid quantity");
  const item={
    title,kind,price_minor:price,details:field("details"),delivery:field("delivery"),
    category:field("category")||null,sku:field("sku")||null,stock,
    list_minor:field("original") ? money(field("original")) : null,
    duration:physical ? null : field("duration")||null,
    shipping_minor:physical ? money(field("shipping")||"0") : 0,
    download_id:download,
  };
  if (kind!=="download" && (!title || title.length>120 || price<=0)) throw Error("Product name and positive price required.");
  if (!physical && kind!=="download" && !item.duration) throw Error("Specify the duration.");
  if (!item.delivery || item.delivery.length>500) throw Error("Enter public delivery instructions.");
  if (kind==="download" && !id && !download && (!title || !process.env.R2_PRIVATE_BUCKET)) throw Error("Provide a title and configure private storage.");
  if (item.list_minor!==null && item.list_minor<price) throw Error("Original price must cover the selling price.");
  const soldFile=form.get("download_file");
  if(kind==="download" && !id && !download && (!(soldFile instanceof File) || !soldFile.size || soldFile.size>14000000))
    throw Error("Select a private file up to 14 MB.");
  const file=form.get("image");
  let image_path:string|undefined;
  if (file instanceof File && file.size) {
    if (file.size>5000000 || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw Error("Use a JPG, PNG or WebP up to 5 MB.");
    const bytes=await resizeToWebp(Buffer.from(await file.arrayBuffer()),1280,960);
    image_path=await uploadPublicObject("catalogue/"+crypto.randomUUID()+".webp",bytes,"image/webp");
  }
  if (kind==="download" && id) {
    const {error}=await db.rpc("edit_catalogue_download",{p_user:user.id,p_item:id,p_title:title,p_price:price,p_details:item.details,p_delivery:item.delivery,p_image:image_path??null});
    if(error){
      if(image_path)await deletePublicObject(image_path);
      throw Error("Could not save download. Refresh the catalogue.");
    }
    revalidatePath("/dashboard","layout");
    return;
  }
  if (kind==="download" && !download) {
    if (id || !title || !(soldFile instanceof File) || !soldFile.size) throw Error("A name and digital file are required.");
    const path="digital-products/"+crypto.randomUUID();
    try {
      await uploadPrivateObject(path,Buffer.from(await soldFile.arrayBuffer()),"application/octet-stream");
    } catch {
      if(image_path)await deletePublicObject(image_path);
      throw Error("File upload failed. Please retry.");
    }
    const {error}=await db.rpc("create_catalogue_download",{
      p_owner:user.id,p_title:title,p_price:price,p_delivery:item.delivery,p_path:path,
      p_filename:soldFile.name,p_bytes:soldFile.size,p_bucket:process.env.R2_PRIVATE_BUCKET,p_image:image_path??null
    });
    if (error) {
      await deletePrivateObject(path);
      if (image_path) await deletePublicObject(image_path);
      throw Error(error.message);
    }
    revalidatePath("/dashboard","layout");
    return;
  }
  const table=db.from("catalogue_items");
  const values={...item,...(image_path ? {image_path}:{})};
  const result=id ? await table.update(values).eq("id",id).eq("user_id",user.id).eq("kind",kind).select("id").single()
    : await table.insert({...values,user_id:user.id});
  if (result.error) {
    if (image_path) await deletePublicObject(image_path);
    throw Error(result.error.message);
  }
  revalidatePath("/dashboard","layout");
}

export async function archiveItem(form:FormData) {
  const owner=await seller();
  const {error}=await createAdminClient().from("catalogue_items").update({archived:form.get("archive")==="yes"})
    .eq("user_id",owner.id).eq("id",form.get("id")).select("id").single();
  if (error) throw Error("Could not update listing");
  revalidatePath("/dashboard","layout");
}

export async function changeOrder(form:FormData) {
  const owner=await seller();
  const {error}=await createAdminClient().rpc("change_store_order",{
    p_owner:owner.id,p_order:form.get("id"),p_state:form.get("state")
  });
  if (error) throw Error(error.message);
  revalidatePath("/dashboard","layout");
}
