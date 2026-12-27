import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/current-user";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  return NextResponse.json({ studio:!!process.env.STUDIO_PROVIDER_URL?.startsWith("https://") && !!process.env.STUDIO_PROVIDER_TOKEN, workspace: user.last_workspace, id: user.id, name: user.name, email: user.email });
}
