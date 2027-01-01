import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import project from '../../supabase/project.json';

const url = String(import.meta.env?.VITE_SUPABASE_URL || project.url).trim();
const key = String(import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || project.publishableKey).trim();

function configure(): SupabaseClient | null {
  try {
    return url && key.startsWith('sb_publishable_') ? createClient(url, key, {
      auth: { flowType: 'pkce', detectSessionInUrl: false },
    }) : null;
  } catch {
    return null;
  }
}

export const supabase = configure();

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Valuto could not connect. Check the Supabase URL and publishable key.');
  return supabase;
}

export async function googleSignInEnabled(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(new URL('/auth/v1/settings', url), {
      headers: { apikey: key },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Could not reach Valuto authentication.');
    const settings: { external?: { google?: boolean } } = await response.json();
    return settings.external?.google === true;
  } finally {
    clearTimeout(timeout);
  }
}
