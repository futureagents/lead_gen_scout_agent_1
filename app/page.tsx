import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">Scout</h1>
        <p className="max-w-md text-muted-foreground">
          Scout finds new clients for your AI automation agency. It finds,
          checks and scores leads. You decide who to contact.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/login" className={buttonVariants()}>
          Log in
        </Link>
        <Link href="/signup" className={buttonVariants({ variant: "outline" })}>
          Create account
        </Link>
        <Link href="/health" className={buttonVariants({ variant: "ghost" })}>
          API Health
        </Link>
      </div>
    </main>
  );
}
