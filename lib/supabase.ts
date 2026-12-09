import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export const MEH_EMAIL =
  process.env.NEXT_PUBLIC_MEH_EMAIL || 'hadimehthashrobotics@gmail.com';

/**
 * Returns the configured single-user email, falling back to the default account.
 */
export function getMehEmail(): string {
  return MEH_EMAIL;
}

/**
 * Checks that required public Supabase env vars are present and logs
 * any missing variable via console.error.
 */
export function validateSupabaseEnv(): string[] {
  const missing: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    missing.push('NEXT_PUBLIC_SUPABASE_URL');
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }

  for (const name of missing) {
    console.error(`Missing required environment variable: ${name}`);
  }

  return missing;
}

/**
 * Returns a browser-only Supabase client configured to persist the session
 * in window.sessionStorage so closing the app/tab requires the PIN again.
 */
export function getSupabaseClient(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables.'
    );
  }

  browserClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      storage: typeof window !== 'undefined' ? window.sessionStorage : undefined,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });

  return browserClient;
}
