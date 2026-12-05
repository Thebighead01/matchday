// Central place to read configuration. Throws a clear message when a required key is missing.
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}
const num = (name: string, d: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && process.env[name] !== "" && process.env[name] != null ? v : d;
};

export const env = {
  apiFootballKey: () => req("API_FOOTBALL_KEY"),
  apiFootballRpm: () => num("API_FOOTBALL_RPM", 10), // free plan: 10 requests/minute
  oddsBookmakerId: () => num("ODDS_BOOKMAKER_ID", 8), // 8 = Bet365 in API-Football
  oddsMaxPages: () => num("ODDS_MAX_PAGES", 3),
  supabaseUrl: () => req("SUPABASE_URL"),
  supabaseKey: () => req("SUPABASE_SERVICE_ROLE_KEY"),
  appPassword: () => req("APP_PASSWORD"),
  appSecret: () => req("APP_SECRET"),
  cronSecret: () => process.env.CRON_SECRET || process.env.APP_SECRET || "",
  anthropicKey: () => req("ANTHROPIC_API_KEY"),
  researchModel: () => process.env.RESEARCH_MODEL || "claude-sonnet-5-5",
  researchMaxSearches: () => num("RESEARCH_MAX_SEARCHES", 8),
  leagueMode: () => (process.env.LEAGUE_MODE === "all" ? "all" : "tracked") as "all" | "tracked",
  leagueIds: () => (process.env.LEAGUE_IDS || "").split(",").map((s) => Number(s.trim())).filter(Boolean),
  syncDaysAhead: () => num("SYNC_DAYS_AHEAD", 1), // free API plan only allows yesterday..tomorrow
  marketBlend: () => Math.min(1, Math.max(0, num("MARKET_BLEND", 0.5))),
  timezone: () => process.env.APP_TIMEZONE || "Africa/Lagos",
};
