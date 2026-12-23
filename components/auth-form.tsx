"use client";

import Link from "next/link";
import { useActionState } from "react";

import { signIn, signUp, type AuthFormState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: AuthFormState = {};

const text = {
  login: {
    title: "Log in to Scout",
    description: "Use the email and password of your Scout account.",
    button: "Log in",
    busy: "Logging in…",
    other: "No account yet?",
    otherLink: "Create an account",
    otherHref: "/signup",
  },
  signup: {
    title: "Create your Scout account",
    description: "Pick an email and a password with at least 8 characters.",
    button: "Create account",
    busy: "Creating account…",
    other: "Already have an account?",
    otherLink: "Log in",
    otherHref: "/login",
  },
} as const;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [state, formAction, pending] = useActionState(
    mode === "login" ? signIn : signUp,
    initialState,
  );
  const t = text[mode];

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={state.email ?? ""}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={8}
              required
            />
          </div>
          <div aria-live="polite">
            {state.error ? (
              <p className="text-sm text-destructive">{state.error}</p>
            ) : null}
            {state.notice ? (
              <p className="text-sm text-foreground">{state.notice}</p>
            ) : null}
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? t.busy : t.button}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="gap-1 text-sm text-muted-foreground">
        {t.other}
        <Link
          href={t.otherHref}
          className="text-foreground underline underline-offset-4"
        >
          {t.otherLink}
        </Link>
      </CardFooter>
    </Card>
  );
}
