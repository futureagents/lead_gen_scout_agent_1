"use client";

import { BellRing, Bookmark, Megaphone, SearchX, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";

import { OpportunityCard } from "@/components/app/opportunities/opportunity-card";
import type {
  OpportunityList,
  TabKey,
} from "@/components/app/opportunities/types";
import { EmptyState } from "@/components/app/page-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS: {
  key: TabKey;
  label: string;
  icon: LucideIcon;
  emptyTitle: string;
  emptyText: string;
}[] = [
  {
    key: "new",
    label: "New",
    icon: Megaphone,
    emptyTitle: "No new opportunities",
    emptyText:
      "Run Demand Watch to look for people on Freelancer.com and Reddit who want something you build.",
  },
  {
    key: "saved",
    label: "Saved",
    icon: Bookmark,
    emptyTitle: "Nothing saved yet",
    emptyText: "Press Save on a card to keep it here.",
  },
  {
    key: "dismissed",
    label: "Dismissed",
    icon: Trash2,
    emptyTitle: "Nothing dismissed",
    emptyText: "Cards you dismiss move here. You can bring them back.",
  },
  {
    key: "alerts",
    label: "Alerts",
    icon: BellRing,
    emptyTitle: "No alerts yet",
    emptyText:
      "Strong matches that reach your alert score show up here. You can change the score in Settings.",
  },
];

const SOURCES = [
  { value: "all", label: "All sources" },
  { value: "freelancer", label: "Freelancer.com" },
  { value: "reddit", label: "Reddit" },
];

const SCORES = [
  { value: "0", label: "Any score" },
  { value: "40", label: "40 or more" },
  { value: "55", label: "55 or more" },
  { value: "70", label: "70 or more" },
  { value: "85", label: "85 or more" },
];

export function OpportunityBoard({
  lists,
}: {
  lists: Record<TabKey, OpportunityList>;
}) {
  const [source, setSource] = useState("all");
  const [minScore, setMinScore] = useState("0");

  const clear = () => {
    setSource("all");
    setMinScore("0");
  };

  return (
    <Tabs defaultValue="new" className="gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <TabsList className="w-full sm:w-fit">
          {TABS.map(({ key, label }) => (
            <TabsTrigger key={key} value={key}>
              {label}
              <span className="text-xs text-muted-foreground tabular-nums">
                {lists[key].total}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="grid grid-cols-2 gap-3">
          <Filter
            id="source-filter"
            label="Source"
            items={SOURCES}
            value={source}
            onChange={setSource}
          />
          <Filter
            id="score-filter"
            label="Minimum score"
            items={SCORES}
            value={minScore}
            onChange={setMinScore}
          />
        </div>
      </div>

      {TABS.map((tab) => {
        const { items, total } = lists[tab.key];
        const shown = items.filter(
          (item) =>
            (source === "all" || item.source === source) &&
            item.score >= Number(minScore),
        );
        return (
          <TabsContent
            key={tab.key}
            value={tab.key}
            className="flex flex-col gap-4"
          >
            {tab.key === "alerts" ? (
              <p className="text-sm text-muted-foreground">
                Alerts are recorded here, not sent yet. No email, Telegram or
                WhatsApp message goes out.
              </p>
            ) : null}
            {items.length === 0 ? (
              <EmptyState
                icon={tab.icon}
                title={tab.emptyTitle}
                description={tab.emptyText}
              />
            ) : shown.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="Nothing matches these filters"
                description="Pick another source or a lower minimum score."
                action={
                  <Button variant="outline" onClick={clear}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              shown.map((item) => <OpportunityCard key={item.id} item={item} />)
            )}
            {total > items.length ? (
              <p className="text-sm text-muted-foreground">
                Only the first {items.length} of {total} are loaded. Save or
                dismiss some to see the rest.
              </p>
            ) : null}
          </TabsContent>
        );
      })}
    </Tabs>
  );
}

function Filter({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger id={id} className="w-full sm:w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
