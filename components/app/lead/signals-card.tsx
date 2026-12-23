import { ExternalLink } from "@/components/app/lead/external-link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { SignalRow } from "@/lib/database.types";
import { timeAgo } from "@/lib/format";

/** "no_online_booking" → "No online booking". */
function kindLabel(kind: string): string {
  const words = kind.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function SignalsCard({
  signals,
  scored,
  now,
}: {
  signals: SignalRow[];
  scored: boolean;
  now: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Signals</h2>
        </CardTitle>
        <CardDescription>
          Signs that this business needs what you sell.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {signals.length === 0 ? (
          <p className="text-muted-foreground">
            {scored
              ? "The last check left no signs from the past 90 days."
              : "No signals yet. Scout looks for them when it scores the lead."}
          </p>
        ) : (
          <ul className="flex flex-col divide-y">
            {signals.map((signal) => (
              <li
                key={signal.id}
                className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
              >
                <span className="font-medium break-words">
                  {kindLabel(signal.kind)}
                </span>
                <span className="break-words text-muted-foreground">
                  {signal.detail}
                </span>
                <span className="flex flex-wrap gap-x-3 text-muted-foreground">
                  <ExternalLink href={signal.evidence_url}>
                    See proof
                    <span className="sr-only">
                      {" "}
                      for {kindLabel(signal.kind)}
                    </span>
                  </ExternalLink>
                  <span>Seen {timeAgo(signal.seen_at, now)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
