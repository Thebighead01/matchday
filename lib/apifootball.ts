// Thin API-Football (v3) client with per-invocation throttling.
// Docs: https://www.api-football.com/documentation-v3
import { env } from "./env.ts";

const BASE = "https://v3.football.api-sports.io";

let lastCall = 0;
export const usage = { calls: 0, remainingToday: null as number | null };

export class ApiFootballError extends Error {}

export async function api<T = any>(path: string, params: Record<string, string | number | undefined> = {}): Promise<{ response: T[]; paging: { current: number; total: number } }> {
  const gap = 60_000 / Math.max(1, env.apiFootballRpm());
  const wait = lastCall + gap - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const res = await fetch(`${BASE}${path}?${qs}`, {
    headers: { "x-apisports-key": env.apiFootballKey() },
    cache: "no-store",
  });
  usage.calls++;
  const rem = res.headers.get("x-ratelimit-requests-remaining");
  if (rem != null) usage.remainingToday = Number(rem);
  if (!res.ok) throw new ApiFootballError(`API-Football ${path} HTTP ${res.status}`);
  const body = await res.json();
  // API-Football reports problems (bad key, plan limits, season not in plan) inside a 200 response.
  const errs = body.errors && (Array.isArray(body.errors) ? body.errors : Object.values(body.errors));
  if (errs && errs.length) throw new ApiFootballError(`API-Football ${path}: ${errs.join("; ")}`);
  return { response: body.response ?? [], paging: body.paging ?? { current: 1, total: 1 } };
}

// Shapes we use (subset of the real payloads)
export interface ApiFixture {
  fixture: { id: number; date: string; status: { short: string }; venue?: { name?: string } };
  league: { id: number; name: string; country: string; logo: string; season: number; round?: string };
  teams: { home: { id: number; name: string; logo: string }; away: { id: number; name: string; logo: string } };
  goals: { home: number | null; away: number | null };
  score?: { fulltime?: { home: number | null; away: number | null }; halftime?: { home: number | null; away: number | null } };
}

export interface ApiOdds {
  fixture: { id: number };
  bookmakers: { id: number; name: string; bets: { id: number; name: string; values: { value: string; odd: string }[] }[] }[];
}

export interface ApiInjury {
  player: { name: string; type: string; reason: string };
  team: { id: number };
  fixture: { id: number };
}
