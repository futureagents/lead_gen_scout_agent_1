"use client";

import {
  Bookmark,
  ExternalLink,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import {
  setOpportunityStatus,
  voteOpportunity,
  type ActionResult,
} from "@/app/(app)/opportunities/actions";
import { ScoreBadge } from "@/components/app/opportunities/score-badge";
import {
  SOURCE_NAMES,
  type OpportunityCardData,
} from "@/components/app/opportunities/types";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { OpportunityStatus } from "@/lib/database.types";

export function OpportunityCard({ item }: { item: OpportunityCardData }) {
  const [pending, startTransition] = useTransition();
  const [vote, showVote] = useOptimistic(item.vote);
  const [error, setError] = useState<string | null>(null);

  function run(action: () => Promise<ActionResult>, before?: () => void) {
    startTransition(async () => {
      before?.();
      let message: string | null = null;
      try {
        const result = await action();
        if (!result.ok) message = result.message;
      } catch {
        message = "That did not save. Check your connection and try again.";
      }
      startTransition(() => setError(message));
    });
  }

  const move = (status: OpportunityStatus) =>
    run(() => setOpportunityStatus({ id: item.id, status }));

  const cast = (thumb: 1 | -1) => {
    // The same thumb again takes the vote back.
    const next = vote === thumb ? null : thumb;
    run(
      () => voteOpportunity({ id: item.id, vote: next }),
      () => showVote(next),
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="min-w-0">
          <h3 className="wrap-anywhere">{item.title}</h3>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="outline">{SOURCE_NAMES[item.source]}</Badge>
          {item.alert && item.status !== "new" ? (
            <Badge variant="secondary">
              {item.status === "saved" ? "Saved" : "Dismissed"}
            </Badge>
          ) : null}
          <span>{item.posted}</span>
        </div>
        <CardAction>
          <ScoreBadge score={item.score} parts={item.parts} />
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Budget</dt>
            <dd className="font-medium">
              {item.budget}
              {item.budgetUsd ? (
                <span className="block font-normal text-muted-foreground">
                  {item.budgetUsd}
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Bids</dt>
            <dd className="font-medium">{item.bids}</dd>
          </div>
        </dl>
        {item.why ? (
          <Section title="Why it fits">
            <p className="wrap-anywhere">{item.why}</p>
          </Section>
        ) : null}
        {item.opening ? (
          <Section title="Opening line you could use">
            <p className="border-l-2 pl-3 wrap-anywhere">{item.opening}</p>
          </Section>
        ) : null}
        {item.redFlags.length > 0 ? (
          <Section title="Red flags">
            <ul className="flex flex-col gap-1">
              {item.redFlags.map((flag, i) => (
                <li key={i} className="flex gap-2">
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 wrap-anywhere">{flag}</span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {item.alert ? (
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Alert recorded {item.alert.when}
            {item.alert.reason ? `: ${item.alert.reason}` : "."}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>

      <CardFooter className="flex-wrap gap-2">
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "outline" })}
          >
            <ExternalLink aria-hidden="true" />
            Open post
          </a>
        ) : null}
        {item.status !== "saved" ? (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => move("saved")}
          >
            <Bookmark aria-hidden="true" />
            Save
          </Button>
        ) : null}
        {item.status !== "new" ? (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => move("new")}
          >
            <Undo2 aria-hidden="true" />
            Back to New
          </Button>
        ) : null}
        {item.status !== "dismissed" ? (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => move("dismissed")}
          >
            <X aria-hidden="true" />
            Dismiss
          </Button>
        ) : null}
        <div className="ml-auto flex gap-1">
          <Button
            variant={vote === 1 ? "default" : "ghost"}
            size="icon"
            aria-label="Thumbs up: show me more like this"
            aria-pressed={vote === 1}
            disabled={pending}
            focusableWhenDisabled
            onClick={() => cast(1)}
          >
            <ThumbsUp aria-hidden="true" />
          </Button>
          <Button
            variant={vote === -1 ? "default" : "ghost"}
            size="icon"
            aria-label="Thumbs down: show me less like this"
            aria-pressed={vote === -1}
            disabled={pending}
            focusableWhenDisabled
            onClick={() => cast(-1)}
          >
            <ThumbsDown aria-hidden="true" />
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-xs text-muted-foreground">{title}</h4>
      {children}
    </section>
  );
}
