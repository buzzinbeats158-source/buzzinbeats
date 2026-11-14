import BroadcastStudio from "@/components/broadcast/BroadcastStudio";
import { getCurrentUser } from "@/lib/data/current-user";
import { redirect } from "next/navigation";

export const metadata = { title: "Broadcast | BuzzinBeats" };
export default async function BroadcastPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <BroadcastStudio userId={user.id} />;
}
