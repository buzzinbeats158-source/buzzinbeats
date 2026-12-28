import { getCurrentUser } from "@/lib/data/current-user";
import { requireFeature } from "@/lib/data/features";
import {
  metadata,
  enabled,
  disconnect,
  lookup,
  reserve,
  save,
} from "@/lib/amazon";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({}, { status: 401 });
  const info = await metadata(user.id);
  return Response.json(
    {
      ...info,
      status: enabled() ? (info?.status ?? "Not Connected") : "Not Connected",
      enabled: enabled(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (
    !user ||
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return Response.json({}, { status: 403 });
  try {
    const { action, id, secret, tag, version, asin } = await request.json();
    if (action === "disconnect") {
      await disconnect(user.id);
      return Response.json({ message: "Disconnected" });
    }
    await requireFeature("amazon");
    if (!enabled() || !(await reserve(user.id, 1)))
      return Response.json(
        { message: "Unavailable. Retry later." },
        { status: 429 },
      );
    if (
      ![id, secret, tag, asin].every(
        (v) => typeof v === "string" && v.trim() && v.length <= 1024,
      ) ||
      version !== "3.2" ||
      !/^[A-Z0-9]{10}$/.test(asin)
    )
      return Response.json(
        { message: "Check credentials, India version and test ASIN." },
        { status: 400 },
      );
    const credentials = { id, secret, tag, version };
    const result = await lookup(credentials)(asin);
    if (!result.data)
      return Response.json({ message: result.error }, { status: 422 });
    if (action === "save") await save(user.id, credentials);
    return Response.json({
      message: action === "save" ? "Connection saved" : "Connection verified",
    });
  } catch {
    return Response.json({ message: "Connection Failed" }, { status: 503 });
  }
}
