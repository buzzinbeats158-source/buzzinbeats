import { cache } from "react";
import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AccountState =
  | { status: "guest" }
  | { status: "complete"; user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>> }
  | { status: "incomplete"; authUser: NonNullable<Awaited<ReturnType<typeof getAuthUser>>>; user: null }
  | { status: "unavailable"; authUser: NonNullable<Awaited<ReturnType<typeof getAuthUser>>> };

async function getAuthUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user;
}

export const getAccountState = cache(async (): Promise<AccountState> => {
  const authUser = await getAuthUser();
  if (!authUser) return { status: "guest" };

  const supabase = await createClient();
  const { data: user, error } = await supabase.from("users").select("*")
    .eq("auth_user_id", authUser.id).maybeSingle();
  if (error) return { status: "unavailable", authUser };
  const googleUser = authUser.app_metadata.providers?.includes("google");
  if (!user || (googleUser && !user.phone?.trim())) return { status: "incomplete", authUser, user: null };
  return { status: "complete", user };
});

/**
 * Resolves the current Supabase Auth session back to the legacy integer
 * `users` row (see migration plan "User identity migration" section —
 * auth.uid() -> users.auth_user_id -> users.id). Returns null if there's
 * no session or the session isn't linked to an application user yet.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser) return null;

  const { data: appUser } = await supabase
    .from("users")
    .select("*")
    .eq("auth_user_id", authUser.id)
    .maybeSingle();

  return appUser;
});
