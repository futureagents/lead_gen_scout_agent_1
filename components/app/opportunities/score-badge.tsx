"use client";

import { useState } from "react";

import { badgeVariants } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { HOT_FROM } from "@/lib/scoring";
import { cn } from "@/lib/utils";

/** The score. Its breakdown opens on hover, on keyboard focus and on tap. */
export function ScoreBadge({
  score,
  parts,
}: {
  score: number;
  parts: { label: string; points: number; max: number }[];
}) {
  const [open, setOpen] = useState(false);
  const spoken = parts
    .map((part) => `${part.label} ${part.points} of ${part.max}`)
    .join(", ");

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        type="button"
        closeOnClick={false}
        onClick={() => setOpen(true)}
        aria-label={`Score ${score} out of 100. ${spoken}.`}
        className={cn(
          badgeVariants({
            variant: score >= HOT_FROM ? "default" : "secondary",
          }),
          "h-7 px-3 text-sm tabular-nums outline-none",
        )}
      >
        {score}/100
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-0.5">
          {parts.map((part) => (
            <div key={part.label} className="contents">
              <dt>{part.label}</dt>
              <dd className="text-right tabular-nums">
                {part.points} / {part.max}
              </dd>
            </div>
          ))}
        </dl>
      </TooltipContent>
    </Tooltip>
  );
}
