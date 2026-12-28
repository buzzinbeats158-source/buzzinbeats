import { creationUsername } from "@/lib/data/page-address";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/current-user";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "Not authenticated" }, { status: 401 });
  let publicUsername: string | null = null;
  try {
    publicUsername = await creationUsername(user);
  } catch {
    // Other consumers of this endpoint can still load account information.
  }
  return NextResponse.json({ publicUsername, studio:!!process.env.STUDIO_PROVIDER_URL?.startsWith("https://") && !!process.env.STUDIO_PROVIDER_TOKEN, workspace: user.last_workspace, id: user.id, name: user.name, email: user.email });
}
