import { redirect } from "next/navigation";
import AuthShell from "@/components/AuthShell";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createProfile } from "@/lib/create-profile";
import { safeReturnTo } from "@/lib/auth/return-to";
import Link from "next/link";

async function profileSetupUser() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email_confirmed_at) redirect("/login");
  const { data: profile, error } = await createAdminClient().from("users")
    .select("id,phone").eq("auth_user_id", user.id).maybeSingle();
  if (error) return { user, profile: null, failed: true as const };
  if (profile?.phone?.trim()) return { user, profile, failed: false as const };
  return { user, profile, failed: false as const };
}

async function savePhone(form: FormData) {
  "use server";
  const { user, profile, failed } = await profileSetupUser();
  if (!user) redirect("/login");
  if (failed) redirect("/auth/phone?error=profile");
  if ((profile as { phone?: string } | null)?.phone?.trim()) {
    redirect(safeReturnTo(String(form.get("next") ?? "")) ?? "/dashboard");
  }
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
  redirect(safeReturnTo(String(form.get("next") ?? "")) ?? "/dashboard");
}

export default async function PhonePage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { user, profile, failed } = await profileSetupUser();
  if (!user) redirect("/login");
  const { error, next } = await searchParams;
  const destination = safeReturnTo(next) ?? "/dashboard";
  if (failed) return <AuthShell heading="Profile temporarily unavailable" subheading="Your sign-in is safe. Try again in a moment.">
    <div className="space-y-4 p-8"><Link className="font-bold text-primary" href={`/auth/phone?next=${encodeURIComponent(destination)}`}>Try again</Link>
      <p className="text-sm text-slate-500">If the problem continues, contact support.</p></div>
  </AuthShell>;
  if (profile?.phone?.trim()) redirect(destination);
  const name = user.user_metadata.full_name || user.user_metadata.name || "";
  return (
    <AuthShell heading="Add your phone number" subheading={`Signed in as ${user.email}`}>
      <form action={savePhone} className="space-y-5 p-8">
        <input type="hidden" name="next" value={destination} />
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
        {error && <p role="alert" className="text-red-600">{error === "invalid" ? "Check your phone number." : error === "profile" ? "We could not load your profile. Try again shortly." : "Could not save your details. Try again or contact support."}</p>}
        <button className="w-full rounded-xl bg-primary p-3 font-bold text-white">Continue to dashboard</button>
      </form>
    </AuthShell>
  );
}
