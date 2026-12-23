// Supabase for the browser. Uses the signed-in user's session, so Row Level
// Security applies: the user only sees and changes their own rows.
import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/database.types";

import { supabasePublishableKey, supabaseUrl } from "./config";

export function createClient() {
  return createBrowserClient<Database>(supabaseUrl(), supabasePublishableKey());
}
