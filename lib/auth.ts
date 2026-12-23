// Who is signed in. Every protected page and every server action calls this
// itself; the proxy only keeps the session fresh, it is not the check.
import "server-only";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export type CurrentUser = { id: string; email: string | null };

export function isMissingEnv(error: unknown): error is Error {
  return (
    error instanceof Error &&
    error.message.startsWith("Missing environment variable")
  );
}

/** The signed-in user, checked with Supabase Auth, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  } catch (error) {
    // Supabase is not set up yet (a variable is missing): nobody is signed in.
    if (isMissingEnv(error)) return null;
    throw error;
  }
}

/** The signed-in user. Sends everyone else to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
