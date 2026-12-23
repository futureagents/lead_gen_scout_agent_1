import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, TableSkeleton } from "@/components/app/page-parts";
import { HealthPanel } from "@/components/health-panel";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "API Health · Scout" };

// The speed check alone can take 30 seconds, so give the actions room.
export const maxDuration = 90;

export default function HealthPage() {
  return (
    <>
      <PageHeader
        title="API Health"
        description="See which outside services Scout can reach with your keys."
      />
      <Suspense fallback={<TableSkeleton rows={10} />}>
        <SignedInHealth />
      </Suspense>
    </>
  );
}

async function SignedInHealth() {
  await requireUser();
  return <HealthPanel />;
}
