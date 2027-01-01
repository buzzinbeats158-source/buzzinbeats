import { getCurrentUser } from "@/lib/data/current-user";

export default async function Notifications() {
  const user = await getCurrentUser();
  return (
    <section className="rounded-3xl bg-white p-8">
      <h1 className="mb-5 text-2xl font-bold">Notifications</h1>
      <h2 className="font-bold">Account email</h2>
      <p>{user?.email}</p>
      <p className="mt-4 text-slate-500">Email alert preferences are currently unavailable.</p>
    </section>
  );
}
