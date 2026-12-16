import "server-only";
import { createClient } from "@supabase/supabase-js";
import { GOOGLE_STORAGE_KEY, GOOGLE_VERIFIER_KEY } from "@/lib/google-oauth";
import { supabaseAuthConfiguration } from "@/lib/server/email-auth";
import { HttpError } from "@/lib/server/staff-auth";

export async function googleAuthClient(verifier?: string) {
  const { url, key, settings } = await supabaseAuthConfiguration();
  if (settings.external?.google !== true) throw new HttpError(503, "Вход через Google ещё не настроен. Пока используйте логин или email.");
  const values = new Map<string, string>(verifier ? [[GOOGLE_VERIFIER_KEY, verifier]] : []);
  const client = createClient(url, key, { auth: {
    flowType: "pkce", storageKey: GOOGLE_STORAGE_KEY,
    // Supabase only uses a custom PKCE storage adapter when persistSession is true.
    // This adapter is a per-request Map, never browser localStorage or a shared store.
    persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
    storage: {
      getItem: (name: string) => values.get(name) ?? null,
      setItem: (name: string, value: string) => { values.set(name, value); },
      removeItem: (name: string) => { values.delete(name); }
    }
  } });
  return { client, values };
}
