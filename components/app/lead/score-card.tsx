import { ExternalLink } from "@/components/app/lead/external-link";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ScoreBand, ScoreRow } from "@/lib/database.types";
import { HOT_FROM, HOT_NEED_FROM } from "@/lib/scoring";

const BANDS: Record<
  ScoreBand,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  hot: { label: "Hot", variant: "default" },
  warm: { label: "Warm", variant: "secondary" },
  cold: { label: "Cold", variant: "outline" },
};

export function BandBadge({ band }: { band: ScoreBand }) {
  return <Badge variant={BANDS[band].variant}>{BANDS[band].label}</Badge>;
}

export function ScoreCard({ score }: { score: ScoreRow | null }) {
  if (!score) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Score</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground">
          No score yet. Press “Score this lead” and Scout checks how well it
          fits and what it needs.
        </CardContent>
      </Card>
    );
  }

  const parts = [
    {
      label: "Fit",
      points: score.fit,
      reason: score.fit_reason,
      proof: score.fit_evidence_url,
    },
    {
      label: "Need",
      points: score.need,
      reason: score.need_reason,
      proof: score.need_evidence_url,
    },
    {
      label: "Can pay",
      points: score.can_pay,
      reason: score.can_pay_reason,
      proof: score.can_pay_evidence_url,
    },
    {
      label: "Reachable",
      points: score.reachable,
      reason: score.reachable_reason,
      proof: score.reachable_evidence_url,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Score</h2>
        </CardTitle>
        <CardDescription>
          <span className="text-3xl font-semibold text-foreground tabular-nums">
            {score.total}
          </span>{" "}
          out of 100
        </CardDescription>
        <CardAction className="flex flex-wrap justify-end gap-2">
          {score.needs_review ? (
            <Badge variant="outline">Scout is unsure</Badge>
          ) : null}
          <BandBadge band={score.band} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {score.total >= HOT_FROM && score.band !== "hot" ? (
          <p className="text-muted-foreground">
            Not Hot, because Need is under {HOT_NEED_FROM} out of 25.
          </p>
        ) : null}
        <dl className="flex flex-col divide-y">
          {parts.map((part) => (
            <div
              key={part.label}
              className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
            >
              <dt className="flex items-baseline justify-between gap-3 font-medium">
                {part.label}
                <span className="tabular-nums">
                  {part.points}
                  <span className="font-normal text-muted-foreground">/25</span>
                </span>
              </dt>
              <dd className="flex flex-col gap-1 text-muted-foreground">
                <span className="break-words">{part.reason}</span>
                {part.proof ? (
                  <span>
                    <ExternalLink href={part.proof}>
                      See proof
                      <span className="sr-only"> for {part.label}</span>
                    </ExternalLink>
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
