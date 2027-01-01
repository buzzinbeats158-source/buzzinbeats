import { requireAdmin } from "@/lib/data/admin";
import { listUsers } from "@/lib/data/user-management";
import { getPlanConfig, planName } from "@/lib/data/subscription-plans";
import UserTable from "./UserTable";

export default async function AdminUsersPage() {
  const owner = await requireAdmin();
  if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") {
    const users = await listUsers();
    return <UserTable ownerId={String(owner.id)} users={users.map(user => ({
      ...user, plan: user.admin ? "Admin" : user.plan || "No Plan",
    }))} />;
  }
  const [users, config] = await Promise.all([listUsers(), getPlanConfig()]);
  return <UserTable ownerId={String(owner.id)} users={users.map(user => ({
    ...user, plan: user.admin ? "Admin" : user.plan ? planName(config, user.plan) : "No Plan",
  }))} />;
}
