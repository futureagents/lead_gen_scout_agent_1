"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { isMissingEnv } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = { error?: string; notice?: string; email?: string };

const credentials = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "The password needs at least 8 characters."),
});

function readForm(formData: FormData) {
  return credentials.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
}

function plainError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("invalid login credentials")) {
    return "Wrong email or password.";
  }
  if (text.includes("email not confirmed")) {
    return "Confirm your email first: open the link we sent you, then log in.";
  }
  if (text.includes("already registered")) {
    return "This email already has an account. Log in instead.";
  }
  if (text.includes("rate limit")) {
    return "Too many tries. Wait a minute and try again.";
  }
  return message;
}

export async function signIn(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = readForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, email };
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) return { error: plainError(error.message), email };
  } catch (error) {
    if (isMissingEnv(error)) return { error: error.message, email };
    throw error;
  }

  redirect("/dashboard");
}

export async function signUp(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const parsed = readForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message, email };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp(parsed.data);
    if (error) return { error: plainError(error.message), email };

    // With email confirmation switched on in Supabase there is no session yet.
    if (!data.session) {
      return {
        notice:
          "Account created. Open the confirmation link in your email, then log in.",
        email,
      };
    }
  } catch (error) {
    if (isMissingEnv(error)) return { error: error.message, email };
    throw error;
  }

  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
