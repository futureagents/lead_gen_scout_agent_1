import { SearchX } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/app/page-parts";
import { buttonVariants } from "@/components/ui/button";

export default function LeadNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="We could not find this lead"
      description="The link may be wrong, or the lead was removed."
      action={
        <Link href="/leads" className={buttonVariants()}>
          Back to leads
        </Link>
      }
    />
  );
}
