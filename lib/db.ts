import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env.ts";

let client: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!client) client = createClient(env.supabaseUrl(), env.supabaseKey(), { auth: { persistSession: false } });
  return client;
}

/** Throw on Supabase errors instead of silently returning null data. */
export function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) { const e = r.error as any; throw new Error(`${what}: ${e.message || e.details || e.hint || e.code || "database unreachable"}`); }
  return r.data as T;
}

export async function upsertChunks(table: string, rows: object[], onConflict: string, size = 500) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await db().from(table).upsert(rows.slice(i, i + size), { onConflict });
    if (error) throw new Error(`upsert ${table}: ${error.message}`);
  }
}
