import { Building2, Flame, Megaphone, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState, LoadError, PageHeader } from "@/components/app/page-parts";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth";
import { getDashboardStats } from "@/lib/dashboard";
import { formatCount, formatUsd } from "@/lib/format";

export const metadata: Metadata = { title: "Dashboard · Scout" };

const CARDS = [
  { title: "Opportunities this week", icon: Megaphone },
  { title: "Leads", icon: Building2 },
  { title: "Hot leads", icon: Flame },
  { title: "Spend today", icon: Wallet },
] as const;

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="A quick look at what Scout has found for you."
      />
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

function StatCard({
  title,
  icon: Icon,
  value,
  hint,
  href,
}: {
  title: string;
  icon: LucideIcon;
  value: string | null;
  hint: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Card className="h-full transition-colors hover:bg-muted/40">
        <CardHeader>
          <CardDescription className="flex items-center justify-between gap-2">
            {title}
            <Icon className="size-4" aria-hidden="true" />
          </CardDescription>
          <CardTitle className="text-3xl font-semibold tabular-nums">
            {value ?? "–"}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {value === null ? "Could not load this number." : hint}
        </CardContent>
      </Card>
    </Link>
  );
}

async function Dashboard() {
  await requireUser();
  const stats = await getDashboardStats(new Date());

  const count = (value: number | null) =>
    value === null ? null : formatCount(value);
  const somethingFailed =
    stats.opportunitiesThisWeek === null ||
    stats.leads === null ||
    stats.hotLeads === null ||
    stats.spendTodayUsd === null;
  const nothingYet =
    stats.opportunitiesThisWeek === 0 &&
    stats.leads === 0 &&
    stats.hotLeads === 0 &&
    stats.spendTodayUsd === 0;

  return (
    <>
      {somethingFailed ? <LoadError what="some of your numbers" /> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title={CARDS[0].title}
          icon={CARDS[0].icon}
          value={count(stats.opportunitiesThisWeek)}
          hint="Matching requests found in the last 7 days."
          href="/opportunities"
        />
        <StatCard
          title={CARDS[1].title}
          icon={CARDS[1].icon}
          value={count(stats.leads)}
          hint="Businesses Scout has saved for you."
          href="/leads"
        />
        <StatCard
          title={CARDS[2].title}
          icon={CARDS[2].icon}
          value={count(stats.hotLeads)}
          hint="Leads scoring 70 or more that clearly need your help."
          href="/leads"
        />
        <StatCard
          title={CARDS[3].title}
          icon={CARDS[3].icon}
          value={
            stats.spendTodayUsd === null ? null : formatUsd(stats.spendTodayUsd)
          }
          hint={
            stats.dailyCostCapUsd === null
              ? "Since midnight UTC."
              : `Of your ${formatUsd(stats.dailyCostCapUsd)} daily limit. Resets at midnight UTC.`
          }
          href="/runs"
        />
      </div>
      {stats.needsSetup ? (
        <EmptyState
          icon={Megaphone}
          title="Tell Scout what to look for"
          description="Add what you sell and the industries you want. Scout needs this before it can find anything for you."
          action={
            <Link href="/settings" className={buttonVariants()}>
              Open Settings
            </Link>
          }
        />
      ) : nothingYet && !somethingFailed ? (
        <EmptyState
          icon={Building2}
          title="Nothing here yet"
          description="Your settings are in place. These numbers fill in after Scout's first run."
        />
      ) : null}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      role="status"
      aria-label="Loading your numbers"
      aria-busy="true"
    >
      {CARDS.map(({ title, icon: Icon }) => (
        <Card key={title}>
          <CardHeader>
            <CardDescription className="flex items-center justify-between gap-2">
              {title}
              <Icon className="size-4" aria-hidden="true" />
            </CardDescription>
            <Skeleton className="h-9 w-20" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-4 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
