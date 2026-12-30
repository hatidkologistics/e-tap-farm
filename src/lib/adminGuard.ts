import { supabase } from "./supabase";

export interface CurrentUserProfile {
  id: string;
  username: string;
  role: "player" | "moderator" | "super_admin";
  status: "active" | "soft_hold" | "hard_lock" | "banned";
}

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
  return data as CurrentUserProfile;
}

export function isSuperAdmin(profile: CurrentUserProfile | null): boolean {
  return Boolean(profile && profile.role === "super_admin" && profile.status === "active");
}
