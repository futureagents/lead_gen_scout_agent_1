import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Create account · Scout" };

export default function SignupPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <AuthForm mode="signup" />
    </main>
  );
}
