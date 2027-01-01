import { getCurrentUser } from "@/lib/data/current-user";
import { requireFeature } from "@/lib/data/features";
import {
  deletePrivateObject,
  downloadPrivateObject,
  uploadPrivateObject,
} from "@/lib/storage/r2";

async function handle(request: Request) {
  await requireFeature("create");
  const user = await getCurrentUser();
  if (!user || user.is_blocked) return new Response(null, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))
    return new Response(null, { status: 400 });
  const key = "page-drafts/" + user.id + "/" + id;
  if (request.method === "DELETE") {
    await deletePrivateObject(key);
    return new Response(null, { status: 204 });
  }
  if (request.method === "PUT") {
    const form = await request.formData();
    const fields = form.get("fields"),
      logo = form.get("logo");
    if (
      typeof fields !== "string" ||
      fields.length > 12000 ||
      (logo &&
        (!(logo instanceof File) ||
          logo.type !== "image/png" ||
          logo.size > 2097152))
    )
      return new Response(null, { status: 422 });
    const bytes =
      logo instanceof File ? Buffer.from(await logo.arrayBuffer()) : undefined;
    if (
      bytes &&
      !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
    )
      return new Response(null, { status: 422 });
    await uploadPrivateObject(
      key,
      Buffer.from(JSON.stringify({ fields, logo: bytes?.toString("base64") })),
      "application/json",
    );
    return new Response(null, { status: 204 });
  }
  try {
    const { fields, logo } = JSON.parse(
      (await downloadPrivateObject(key)).toString(),
    );
    const form = new FormData();
    form.set("fields", fields);
    if (logo)
      form.set(
        "logo",
        new Blob([Uint8Array.from(Buffer.from(logo, "base64"))], {
          type: "image/png",
        }),
        "logo.png",
      );
    return new Response(form, {
      headers: { "Cache-Control": "private,no-store" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
export { handle as GET, handle as PUT, handle as DELETE };
