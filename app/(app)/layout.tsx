import Link from "next/link";
import { Suspense } from "react";

import { signOut } from "@/app/auth/actions";
import { SidebarNav } from "@/components/app/sidebar-nav";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-2 border-b bg-sidebar text-sidebar-foreground md:w-56 md:gap-4 md:border-r md:border-b-0 md:py-2">
        <Link
          href="/dashboard"
          className="px-4.5 pt-3 text-lg font-semibold text-primary md:pt-2"
        >
          Scout
        </Link>
        <Suspense fallback={null}>
          <SidebarNav />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-3 border-b px-4 md:px-6">
          <Suspense fallback={<Skeleton className="h-5 w-48" />}>
            <UserBar />
          </Suspense>
        </header>
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

async function UserBar() {
  const user = await requireUser();
  return (
    <>
      <span className="truncate text-sm text-muted-foreground">
        {user.email ?? "Your account"}
      </span>
      <form action={signOut}>
        <Button type="submit" variant="outline" size="sm">
          Log out
        </Button>
      </form>
    </>
  );
}
