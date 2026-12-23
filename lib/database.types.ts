// Hand-written types for every table in supabase/migrations/.
// Keep this file in step with the migrations. Never generate it with a CLI.
// Matches: 0001_init.sql, 0002_missions_and_alerts.sql

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// Row: what a select returns.
// Insert: `Required` columns must be given, the rest have defaults or are nullable.
// Update: every column optional.
// `Generated` columns are worked out by the database and can never be written.
type Table<
  Row extends Record<string, unknown>,
  Required extends keyof Row,
  Generated extends keyof Row = never,
> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required | Generated>>;
  Update: Partial<Omit<Row, Generated>>;
  Relationships: [];
};

type Timestamps = {
  created_at: string;
  updated_at: string;
};

export type DisplayCurrency =
  "USD" | "INR" | "EUR" | "GBP" | "AUD" | "CAD" | "AED" | "SGD";
export type LeadSource = "google_maps" | "firecrawl_search" | "list_page";
export type LeadStatus = "new" | "enriched" | "scored";
export type JobKind = "demand_watch" | "prospect" | "enrich" | "assess";
export type JobStatus = "queued" | "running" | "done" | "failed";
export type Mission = JobKind | "health";
export type RunTrigger = "schedule" | "queue" | "button";
export type RunStatus =
  "running" | "done" | "failed" | "step_limit" | "cost_cap";
export type RunStepStatus = "ok" | "refused" | "error";
export type OpportunitySource = "freelancer" | "reddit";
export type OpportunityVerdict = "match" | "not_a_buyer" | "off_topic";
export type OpportunityStatus = "new" | "saved" | "dismissed";
export type ContactSource = "website" | "hunter";
export type VerifyStatus =
  | "valid"
  | "invalid"
  | "catch-all"
  | "unknown"
  | "spamtrap"
  | "abuse"
  | "do_not_mail";
export type ScoreBand = "hot" | "warm" | "cold";
export type DraftStatus = "draft" | "used" | "discarded";
export type FeedbackSource = "app" | "telegram";
export type AlertChannel = "email" | "telegram" | "whatsapp";
/** "would_send" is a record-only alert: saved, but nothing was sent. */
export type AlertStatus = "sent" | "failed" | "would_send";
export type DoNotContactKind = "email" | "phone" | "domain";
export type DoNotContactReason =
  "user" | "invalid" | "spamtrap" | "abuse" | "do_not_mail";
export type ReviewKind = "invalid_output" | "failed_job" | "needs_review";
export type ReviewStatus = "open" | "resolved" | "dismissed";

export type ProfileRow = Timestamps & {
  user_id: string;
  services: string;
  target_niches: string[];
  target_countries: string[];
  demand_keywords: string[];
  booking_link: string | null;
  min_budget_usd: number;
  pagespeed_enabled: boolean;
  alert_threshold: number;
  daily_alert_cap: number;
  daily_cost_cap_usd: number;
  email_alerts_on: boolean;
  telegram_chat_id: string | null;
  whatsapp_number: string | null;
  whatsapp_consent_at: string | null;
  display_currency: DisplayCurrency;
  demand_watch_interval_minutes: 15 | 30 | 60;
};

export type LeadRow = Timestamps & {
  id: string;
  user_id: string;
  name: string;
  website: string;
  domain: string;
  country: string;
  city: string | null;
  niche: string | null;
  source: LeadSource;
  source_url: string | null;
  phones: string[];
  emails: string[];
  linkedin_url: string | null;
  instagram_url: string | null;
  founder_name: string | null;
  founder_linkedin_url: string | null;
  notes: string | null;
  directory_code: string | null;
  status: LeadStatus;
  /** Set = the user marked it "do not contact", so it is hidden everywhere. */
  do_not_contact_at: string | null;
};

export type JobRow = Timestamps & {
  id: string;
  user_id: string;
  kind: JobKind;
  payload: Json;
  lead_id: string | null;
  status: JobStatus;
  run_after: string;
  attempts: number;
  max_attempts: number;
  locked_at: string | null;
  last_error: string | null;
};

export type RunRow = Timestamps & {
  id: string;
  user_id: string;
  mission: Mission;
  triggered_by: RunTrigger;
  status: RunStatus;
  job_id: string | null;
  lead_id: string | null;
  model: string | null;
  input: Json | null;
  output: Json | null;
  /** Counts worked out by code, like how many posts were filtered out and why. */
  stats: Json | null;
  step_count: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  error: string | null;
  started_at: string;
  finished_at: string | null;
};

export type RunStepRow = Timestamps & {
  id: string;
  user_id: string;
  run_id: string;
  step_no: number;
  tool_name: string | null;
  tool_input: Json | null;
  tool_result: Json | null;
  status: RunStepStatus;
  error: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  duration_ms: number | null;
};

export type OpportunityRow = Timestamps & {
  id: string;
  user_id: string;
  source: OpportunitySource;
  external_id: string;
  url: string;
  title: string;
  description: string | null;
  project_type: "fixed" | "hourly" | null;
  budget_min_amount: number | null;
  budget_max_amount: number | null;
  budget_currency: string | null;
  budget_min_usd_equivalent: number | null;
  budget_max_usd_equivalent: number | null;
  bid_count: number | null;
  posted_at: string | null;
  posted_at_estimated: boolean;
  verdict: OpportunityVerdict;
  fit_score: number;
  budget_score: number;
  freshness_score: number;
  competition_score: number;
  clarity_score: number;
  score_total: number;
  why_it_fits: string | null;
  suggested_opening: string | null;
  red_flags: string[];
  status: OpportunityStatus;
  run_id: string | null;
};

export type ContactRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string;
  full_name: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  source: ContactSource;
  /** The page or service link where the person was found. */
  source_url: string | null;
  hunter_score: number | null;
  verify_status: VerifyStatus | null;
  verify_sub_status: string | null;
  verified_at: string | null;
  /** Worked out by the database: true only when verify_status is "valid". */
  is_usable: boolean;
};

export type SignalRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string;
  run_id: string | null;
  kind: string;
  detail: string;
  evidence_url: string;
  seen_at: string;
};

export type ScoreRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string;
  run_id: string | null;
  fit: number;
  need: number;
  can_pay: number;
  reachable: number;
  fit_reason: string;
  need_reason: string;
  can_pay_reason: string;
  reachable_reason: string;
  /** Worked out by the database: fit + need + can_pay + reachable. */
  total: number;
  band: ScoreBand;
  evidence_urls: string[];
  /** One proof link per part. Null only when that part was skipped. */
  fit_evidence_url: string | null;
  need_evidence_url: string | null;
  can_pay_evidence_url: string | null;
  reachable_evidence_url: string | null;
  needs_review: boolean;
  next_best_step: string | null;
};

export type DraftRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string | null;
  opportunity_id: string | null;
  channel: string;
  subject: string | null;
  body: string;
  status: DraftStatus;
  run_id: string | null;
};

export type FeedbackRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string | null;
  opportunity_id: string | null;
  vote: 1 | -1;
  source: FeedbackSource;
  note: string | null;
};

export type AlertRow = Timestamps & {
  id: string;
  user_id: string;
  lead_id: string | null;
  opportunity_id: string | null;
  /** Null only when status is "would_send". */
  channel: AlertChannel | null;
  status: AlertStatus;
  score: number | null;
  reason: string | null;
  provider_message_id: string | null;
  error: string | null;
  sent_at: string | null;
};

export type DoNotContactRow = Timestamps & {
  id: string;
  user_id: string;
  kind: DoNotContactKind;
  value: string;
  reason: DoNotContactReason;
  lead_id: string | null;
};

export type SeenItemRow = Timestamps & {
  id: string;
  user_id: string;
  source: string;
  external_id: string;
  url: string | null;
  first_seen_at: string;
  last_seen_at: string;
};

export type ReviewItemRow = Timestamps & {
  id: string;
  user_id: string;
  kind: ReviewKind;
  mission: string | null;
  run_id: string | null;
  job_id: string | null;
  lead_id: string | null;
  opportunity_id: string | null;
  reason: string;
  payload: Json | null;
  status: ReviewStatus;
  resolved_at: string | null;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "user_id">;
      leads: Table<
        LeadRow,
        "user_id" | "name" | "website" | "domain" | "country" | "source"
      >;
      jobs: Table<JobRow, "user_id" | "kind">;
      runs: Table<RunRow, "user_id" | "mission" | "triggered_by">;
      run_steps: Table<RunStepRow, "user_id" | "run_id" | "step_no">;
      opportunities: Table<
        OpportunityRow,
        "user_id" | "source" | "external_id" | "url" | "title" | "verdict"
      >;
      contacts: Table<
        ContactRow,
        "user_id" | "lead_id" | "source",
        "is_usable"
      >;
      signals: Table<
        SignalRow,
        "user_id" | "lead_id" | "kind" | "detail" | "evidence_url"
      >;
      scores: Table<
        ScoreRow,
        | "user_id"
        | "lead_id"
        | "fit"
        | "need"
        | "can_pay"
        | "reachable"
        | "fit_reason"
        | "need_reason"
        | "can_pay_reason"
        | "reachable_reason"
        | "band"
        | "evidence_urls",
        "total"
      >;
      drafts: Table<DraftRow, "user_id" | "channel" | "body">;
      feedback: Table<FeedbackRow, "user_id" | "vote">;
      alerts: Table<AlertRow, "user_id" | "status">;
      do_not_contact: Table<DoNotContactRow, "user_id" | "kind" | "value">;
      seen_items: Table<SeenItemRow, "user_id" | "source" | "external_id">;
      review_items: Table<ReviewItemRow, "user_id" | "kind" | "reason">;
    };
    Views: { [_ in never]: never };
    Functions: {
      /** Locks and returns the next due jobs. Server only. */
      claim_jobs: {
        Args: { p_limit?: number };
        Returns: JobRow[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
