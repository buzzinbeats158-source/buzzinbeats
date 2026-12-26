import { customerFeatures } from "@/lib/data/features";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(await customerFeatures(), { headers: { "Cache-Control": "private, no-store" } });
}
