import { redirect } from "next/navigation";
import AuthShell from "@/components/AuthShell";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createProfile } from "@/lib/create-profile";

async function googleUser() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email_confirmed_at || !user.app_metadata.providers?.includes("google")) redirect("/login");
  const { data: profile, error } = await createAdminClient().from("users")
    .select("id,phone").eq("auth_user_id", user.id).maybeSingle();
  if (error) throw new Error("Unable to load your profile.");
  if (profile?.phone?.trim()) redirect("/dashboard");
  return { user, profile };
}

async function savePhone(form: FormData) {
  "use server";
  const { user, profile } = await googleUser();
  const phone = String(form.get("phone") ?? "").trim();
  const phone_code = String(form.get("phone_code") ?? "");
  if (!/^[0-9]{7,12}$/.test(phone) || !["+91", "+1", "+44", "+971", "+61", "+65"].includes(phone_code)) {
    redirect("/auth/phone?error=invalid");
  }
  if (profile) {
    const { error } = await createAdminClient().from("users").update({ phone, phone_code })
      .eq("auth_user_id", user.id);
    if (error) redirect("/auth/phone?error=save");
  } else {
    const response = await createProfile(user, String(form.get("name") ?? ""), phone, phone_code);
    if (!response.ok) redirect("/auth/phone?error=save");
  }
  redirect("/dashboard");
}

export default async function PhonePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { user, profile } = await googleUser();
  const { error } = await searchParams;
  const name = user.user_metadata.full_name || user.user_metadata.name || "";
  return (
    <AuthShell heading="Add your phone number" subheading={`Signed in as ${user.email}`}>
      <form action={savePhone} className="space-y-5 p-8">
        {!profile && (
          <label className="block font-semibold">Full name
            <input name="name" required maxLength={255} defaultValue={name} autoComplete="name"
              className="mt-2 w-full rounded-xl border border-slate-200 p-3" />
          </label>
        )}
        <label htmlFor="phone" className="block font-semibold">Phone number for payments</label>
        <div className="flex gap-2">
          <select name="phone_code" aria-label="Country code" className="rounded-xl border border-slate-200 px-2">
            {["+91", "+1", "+44", "+971", "+61", "+65"].map(code => <option key={code}>{code}</option>)}
          </select>
          <input id="phone" name="phone" type="tel" autoComplete="tel-national" required pattern="[0-9]{7,12}"
            title="Enter 7 to 12 digits without the country code" placeholder="Phone number"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 p-3" />
        </div>
        {error && <p role="alert" className="text-red-600">{error === "invalid" ? "Check your phone number." : "Could not save your details. Try again or contact support."}</p>}
        <button className="w-full rounded-xl bg-primary p-3 font-bold text-white">Continue to dashboard</button>
      </form>
    </AuthShell>
  );
}
