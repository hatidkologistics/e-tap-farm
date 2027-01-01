import { supabase } from "./supabase";

export interface CurrentUserProfile {
  id: string;
  email: string;
  username: string;
  role: "player" | "moderator" | "super_admin";
  status: "active" | "soft_hold" | "hard_lock" | "banned";
}

export const SUPER_ADMIN_EMAIL = "hatidkologistics@gmail.com";
export const QA_TIMER_EMAIL = "monskiealala@gmail.com";

export async function getCurrentUserProfile(): Promise<CurrentUserProfile | null> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !data) return null;
  return { ...data, email: user.email ?? "" } as CurrentUserProfile;
}

export function isSuperAdmin(profile: CurrentUserProfile | null): boolean {
  return Boolean(
    profile
    && profile.email.toLowerCase() === SUPER_ADMIN_EMAIL
    && profile.status === "active"
  );
}
