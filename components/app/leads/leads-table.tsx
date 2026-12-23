"use client";

import Link from "next/link";
import { useState } from "react";

import type { BestContact } from "@/components/app/leads/best-contact";
import {
  BulkActions,
  type BulkCosts,
} from "@/components/app/leads/bulk-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { LeadSource, LeadStatus, ScoreBand } from "@/lib/database.types";

export type LeadListItem = {
  id: string;
  name: string;
  domain: string;
  /** Null when the saved website is not an http(s) link. */
  websiteHref: string | null;
  city: string | null;
  countryName: string;
  source: LeadSource;
  status: LeadStatus;
  score: { total: number; band: ScoreBand } | null;
  contact: BestContact | null;
};

const STATUS_NAMES: Record<LeadStatus, string> = {
  new: "New",
  enriched: "Contacts checked",
  scored: "Scored",
};

const SOURCE_NAMES: Record<LeadSource, string> = {
  google_maps: "Google Maps",
  firecrawl_search: "Web search",
  list_page: "List article",
};

const BANDS: Record<
  ScoreBand,
  { name: string; variant: "default" | "secondary" | "outline" }
> = {
  hot: { name: "Hot", variant: "default" },
  warm: { name: "Warm", variant: "secondary" },
  cold: { name: "Cold", variant: "outline" },
};

const CHECKS = {
  valid: { name: "Valid", variant: "default" },
  risky: { name: "Risky", variant: "destructive" },
  unchecked: { name: "Not checked", variant: "outline" },
} as const;

type StatusFilter = "all" | LeadStatus;
type BandFilter = "all" | ScoreBand | "none";

const STATUS_ITEMS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "Any status" },
  { value: "new", label: STATUS_NAMES.new },
  { value: "enriched", label: STATUS_NAMES.enriched },
  { value: "scored", label: STATUS_NAMES.scored },
];

const BAND_ITEMS: { value: BandFilter; label: string }[] = [
  { value: "all", label: "Any score" },
  { value: "hot", label: "Hot" },
  { value: "warm", label: "Warm" },
  { value: "cold", label: "Cold" },
  { value: "none", label: "Not scored" },
];

function Filter<T extends string>({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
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

function ContactCell({ contact }: { contact: BestContact | null }) {
  if (!contact) return <span className="text-muted-foreground">None yet</span>;
  const check = contact.check ? CHECKS[contact.check] : null;
  return (
    <div className="flex flex-col gap-1">
      {contact.name ? (
        <span>
          {contact.name}
          {contact.role ? (
            <span className="text-muted-foreground">, {contact.role}</span>
          ) : null}
        </span>
      ) : null}
      {contact.detail ? (
        <span className="flex items-center gap-2">
          {contact.detail}
          {check ? <Badge variant={check.variant}>{check.name}</Badge> : null}
        </span>
      ) : null}
    </div>
  );
}

export function LeadsTable({
  leads,
  total,
  costs,
}: {
  leads: LeadListItem[];
  /** How many leads the user has in all. More than `leads` when the list is cut. */
  total: number;
  costs: BulkCosts;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [band, setBand] = useState<BandFilter>("all");
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  const wanted = search.trim().toLowerCase();
  const shown = leads.filter(
    (lead) =>
      (status === "all" || lead.status === status) &&
      (band === "all" || (lead.score?.band ?? "none") === band) &&
      lead.name.toLowerCase().includes(wanted),
  );
  // Only leads on screen count, so no action reaches one the user cannot see.
  const selected = shown.filter((lead) => checked.has(lead.id));
  const allSelected = shown.length > 0 && selected.length === shown.length;

  function check(leads: LeadListItem[], on: boolean) {
    setChecked((before) => {
      const after = new Set(before);
      for (const lead of leads) {
        if (on) after.add(lead.id);
        else after.delete(lead.id);
      }
      return after;
    });
  }

  const filtered = wanted !== "" || status !== "all" || band !== "all";

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:flex sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="lead-search">Search by name</Label>
          <Input
            id="lead-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Business name"
          />
        </div>
        <Filter
          id="lead-status"
          label="Status"
          items={STATUS_ITEMS}
          value={status}
          onChange={setStatus}
        />
        <Filter
          id="lead-band"
          label="Score"
          items={BAND_ITEMS}
          value={band}
          onChange={setBand}
        />
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtered
          ? `${shown.length} of ${leads.length} leads match.`
          : `${leads.length} ${leads.length === 1 ? "lead" : "leads"}.`}
        {total > leads.length
          ? ` You have ${total} leads. This page shows the newest ${leads.length}, and the search and filters look only at those.`
          : null}
      </p>
      <BulkActions
        selected={selected}
        costs={costs}
        onClear={() => setChecked(new Set())}
      />
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
          No leads match your search and filters.
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatus("all");
              setBand("all");
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-3">
                  <Checkbox
                    aria-label="Select all leads shown"
                    checked={allSelected}
                    indeterminate={selected.length > 0 && !allSelected}
                    onCheckedChange={(on) => check(shown, on)}
                  />
                </TableHead>
                <TableHead>Business</TableHead>
                <TableHead>Website</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Best contact</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((lead) => (
                <TableRow
                  key={lead.id}
                  data-state={checked.has(lead.id) ? "selected" : undefined}
                >
                  <TableCell className="w-10 pl-3">
                    <Checkbox
                      aria-label={`Select ${lead.name}`}
                      checked={checked.has(lead.id)}
                      onCheckedChange={(on) => check([lead], on)}
                    />
                  </TableCell>
                  <TableCell className="max-w-xs min-w-36 font-medium whitespace-normal">
                    <Link
                      href={`/leads/${lead.id}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {lead.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {lead.websiteHref ? (
                      <a
                        href={lead.websiteHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline-offset-4 hover:underline"
                      >
                        {lead.domain}
                      </a>
                    ) : (
                      lead.domain
                    )}
                  </TableCell>
                  <TableCell>
                    {[lead.city, lead.countryName].filter(Boolean).join(", ")}
                  </TableCell>
                  <TableCell>{SOURCE_NAMES[lead.source]}</TableCell>
                  <TableCell>
                    {lead.score ? (
                      <Badge variant={BANDS[lead.score.band].variant}>
                        {BANDS[lead.score.band].name} {lead.score.total}
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <ContactCell contact={lead.contact} />
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{STATUS_NAMES[lead.status]}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
