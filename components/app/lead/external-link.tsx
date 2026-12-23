import type { ReactNode } from "react";

import { httpLink } from "@/lib/scoring";

/** A link that came from the web. Not a real web address: plain text only. */
export function ExternalLink({
  href,
  children,
}: {
  href: string | null;
  children: ReactNode;
}) {
  const safe = httpLink(href);
  if (!safe) return <span className="break-words">{children}</span>;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noopener noreferrer"
      className="break-words text-foreground underline underline-offset-4 hover:no-underline"
    >
      {children}
    </a>
  );
}
