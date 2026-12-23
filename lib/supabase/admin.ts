// Supabase with the secret key. It skips Row Level Security, so it is for
// trusted server work only: the jobs queue, the agent loop, alerts, webhooks.
// Every query must filter by user_id itself. Never import this in a component.
import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { requireEnv } from "@/lib/env.server";

import { supabaseUrl } from "./config";

let adminClient: SupabaseClient<Database> | undefined;

export function createAdminClient(): SupabaseClient<Database> {
  adminClient ??= createClient<Database>(
    supabaseUrl(),
    requireEnv("SUPABASE_SECRET_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  return adminClient;
}
