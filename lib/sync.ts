// Data sync. Designed to run within one serverless invocation under a time budget:
// each step checks the deadline and the next run picks up whatever was left.
import { api, usage, type ApiFixture, type ApiInjury, type ApiOdds } from "./apifootball.ts";
import { db, must, upsertChunks } from "./db.ts";
import { env } from "./env.ts";
import { TRACKED_LEAGUES } from "./leagues.ts";
import { mapApiOdd, settle } from "./markets.ts";
import { fitLeague, type Result } from "./model.ts";
import { FD_CODES, fetchSeason, firstHalfShare, indexResults, teamHistory } from "./footballdata.ts";
import { fixturesWindow, logCalls, settleCalls } from "./track.ts";
import { matchTeams } from "./teammatch.ts";

const FINISHED = new Set(["FT", "AET", "PEN"]);
const VOID = new Set(["CANC", "ABD", "AWD", "WO"]);

export interface SyncLog { steps: string[]; errors: string[]; apiCalls: number; remainingToday: number | null; done: boolean }

function dateStr(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function syncDates(): string[] {
  const tz = env.timezone();
  const out: string[] = [];
  for (let i = -1; i <= env.syncDaysAhead(); i++) out.push(dateStr(new Date(Date.now() + i * 864e5), tz));
  return out;
}

function allowed(leagueId: number): boolean {
  if (env.leagueMode() === "all") return true;
  const ids = env.leagueIds();
  return ids.length ? ids.includes(leagueId) : TRACKED_LEAGUES.some((l) => l.id === leagueId);
}

async function storeFixtures(list: ApiFixture[]) {
  const leagues = new Map<number, object>(), teams = new Map<number, object>(), fixtures: object[] = [];
  for (const f of list) {
    leagues.set(f.league.id, { id: f.league.id, name: f.league.name, country: f.league.country, logo: f.league.logo, season: f.league.season });
    teams.set(f.teams.home.id, { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo });
    teams.set(f.teams.away.id, { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo });
    const ft = f.score?.fulltime;
    fixtures.push({
      id: f.fixture.id, league_id: f.league.id, season: f.league.season, kickoff: f.fixture.date,
      status: f.fixture.status.short, home_id: f.teams.home.id, away_id: f.teams.away.id,
      home_goals: ft?.home ?? f.goals.home, away_goals: ft?.away ?? f.goals.away,
      home_ht: f.score?.halftime?.home ?? null, away_ht: f.score?.halftime?.away ?? null,
      round: f.league.round ?? null, venue: f.fixture.venue?.name ?? null, updated_at: new Date().toISOString(),
    });
  }
  await upsertChunks("leagues", [...leagues.values()], "id");
  await upsertChunks("teams", [...teams.values()], "id");
  await upsertChunks("fixtures", fixtures, "id");
}

/** Season-history upserts must not overwrite a league's current season with an old one. */
export async function storeHistory(list: ApiFixture[]) {
  if (!list.length) return;
  const teams = new Map<number, object>();
  for (const f of list) {
    teams.set(f.teams.home.id, { id: f.teams.home.id, name: f.teams.home.name, logo: f.teams.home.logo });
    teams.set(f.teams.away.id, { id: f.teams.away.id, name: f.teams.away.name, logo: f.teams.away.logo });
  }
  await upsertChunks("teams", [...teams.values()], "id");
  await upsertChunks("fixtures", list.map((f) => ({
    id: f.fixture.id, league_id: f.league.id, season: f.league.season, kickoff: f.fixture.date,
    status: f.fixture.status.short, home_id: f.teams.home.id, away_id: f.teams.away.id,
    home_goals: f.score?.fulltime?.home ?? f.goals.home, away_goals: f.score?.fulltime?.away ?? f.goals.away,
    home_ht: f.score?.halftime?.home ?? null, away_ht: f.score?.halftime?.away ?? null,
    round: f.league.round ?? null, venue: f.fixture.venue?.name ?? null, updated_at: new Date().toISOString(),
  })), "id");
}

export async function fitAndStore(leagueId: number) {
  const rows = must(await db().from("fixtures").select("home_id,away_id,home_goals,away_goals,kickoff,status")
    .eq("league_id", leagueId).in("status", [...FINISHED]).order("kickoff", { ascending: false }).limit(2000), "load results") as any[];
  const results: Result[] = rows.filter((r) => r.home_goals != null).map((r) => ({ home: r.home_id, away: r.away_id, hg: r.home_goals, ag: r.away_goals, date: r.kickoff }));
  if (results.length < 10) return false;
  const fit = fitLeague(results);
  await upsertChunks("ratings", [...fit.teams].map(([team_id, t]) => ({ league_id: leagueId, team_id, attack: t.attack, defence: t.defence, games: t.games })), "league_id,team_id");
  must(await db().from("league_params").upsert({ league_id: leagueId, mu: fit.mu, home_adv: fit.homeAdv, rho: fit.rho, matches_used: fit.matches, fitted_at: new Date().toISOString() }), "save params");
  return true;
}

/**
 * Fit a league from football-data.co.uk results (current + previous season) and store ratings
 * against API-Football team ids, matched by name. Returns a short report.
 */
export async function fitFromFootballData(leagueId: number, season: number): Promise<string> {
  const code = FD_CODES[leagueId];
  if (!code) return "no free source";
  const [cur, prev] = await Promise.all([fetchSeason(code, season), fetchSeason(code, season - 1)]);
  const named = [...cur, ...prev];
  if (named.length < 30) return `only ${named.length} results found`;
  const { results, names } = indexResults(named);
  // Promoted teams: in this season's file but not last season's. Start them well below average,
  // otherwise a newly promoted side is treated as mid-table until it has played many games.
  const prevNames = new Set(prev.flatMap((r) => [r.home, r.away]));
  const priors = new Map<number, { attack: number; defence: number }>();
  const promoted: string[] = [];
  if (prevNames.size >= 10) names.forEach((n, i) => { if (!prevNames.has(n)) { priors.set(i, { attack: 0.78, defence: 1.25 }); promoted.push(n); } });
  const fit = fitLeague(results, { priors, prior: 6 });
  // teams we need ratings for: every team appearing in this league's stored fixtures
  const fx = must(await db().from("fixtures").select("home_id,away_id").eq("league_id", leagueId).limit(5000), "league fixtures") as any[];
  const ids = [...new Set(fx.flatMap((f) => [f.home_id, f.away_id]))];
  const teams = must(await db().from("teams").select("id,name").in("id", ids.length ? ids : [-1]), "teams") as any[];
  // only match against teams that played in the current season, so relegated sides don't steal names
  const curNames = new Set(cur.flatMap((r) => [r.home, r.away]));
  const pool = curNames.size >= 10 ? names.filter((n) => curNames.has(n)) : names;
  const map = matchTeams(teams, pool);
  const rows: object[] = [], stats: object[] = [];
  for (const [teamId, name] of map) {
    const t = fit.teams.get(names.indexOf(name));
    if (t) rows.push({ league_id: leagueId, team_id: teamId, attack: t.attack, defence: t.defence, games: t.games });
    stats.push({ league_id: leagueId, team_id: teamId, fd_name: name, hist: teamHistory(named, name), updated_at: new Date().toISOString() });
  }
  await upsertChunks("ratings", rows, "league_id,team_id");
  await upsertChunks("team_stats", stats, "league_id,team_id", 50);
  must(await db().from("league_params").upsert({ league_id: leagueId, mu: fit.mu, home_adv: fit.homeAdv, rho: fit.rho, h1_share: firstHalfShare(named), matches_used: fit.matches, fitted_at: new Date().toISOString() }), "save params");
  const unmatched = teams.filter((t) => !map.has(t.id)).map((t) => t.name);
  return `${fit.matches} results, ${rows.length}/${teams.length} teams matched${promoted.length ? `, promoted: ${promoted.join(", ")}` : ""}${unmatched.length ? ` (unmatched: ${unmatched.slice(0, 4).join(", ")})` : ""}`;
}

export async function runSync(budgetMs = 270_000, only?: ("fixtures" | "results" | "odds" | "injuries" | "settle" | "calls")[]): Promise<SyncLog> {
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  const log: SyncLog = { steps: [], errors: [], apiCalls: 0, remainingToday: null, done: true };
  const want = (s: string) => !only || only.includes(s as any);
  const dates = syncDates();

  const step = async (name: string, fn: () => Promise<void>) => {
    if (left() < 15_000) { log.done = false; log.steps.push(`${name}: skipped (time budget), run sync again`); return; }
    try { await fn(); } catch (e: any) { log.errors.push(`${name}: ${e.message}`); }
  };

  // 1. Fixtures for yesterday .. today+N (all leagues in one call per date).
  if (want("fixtures")) await step("fixtures", async () => {
    let n = 0;
    for (const d of dates) {
      if (left() < 15_000) { log.done = false; break; }
      const { response } = await api<ApiFixture>("/fixtures", { date: d, timezone: "UTC" });
      const keep = response.filter((f) => allowed(f.league.id));
      await storeFixtures(keep);
      n += keep.length;
    }
    log.steps.push(`fixtures: ${n} stored for ${dates[0]}…${dates.at(-1)}`);
  });

  // 2. Results history for leagues with upcoming games, refreshed at most every 20h. Then refit.
  if (want("results")) await step("results", async () => {
    const from = new Date(Date.now() - 864e5).toISOString();
    const upcoming = must(await db().from("fixtures").select("league_id").gte("kickoff", from).limit(5000), "upcoming") as any[];
    const ids = [...new Set(upcoming.map((r) => r.league_id))];
    const leagues = must(await db().from("leagues").select("id,season,results_synced_at").in("id", ids.length ? ids : [-1]), "leagues") as any[];
    // football-data leagues cost no API calls, so refit them hourly; API-history leagues daily.
    const stale = leagues.filter((l) => !l.results_synced_at || Date.now() - new Date(l.results_synced_at).getTime() > (FD_CODES[l.id] ? 1 : 20) * 3600e3);
    let done = 0;
    for (const l of stale) {
      if (left() < 25_000) { log.done = false; break; }
      if (FD_CODES[l.id]) {
        // free results source; no API calls used
        try {
          const report = await fitFromFootballData(l.id, l.season);
          log.steps.push(`model ${l.id}: ${report}`);
          must(await db().from("leagues").update({ results_synced_at: new Date().toISOString() }).eq("id", l.id), "mark synced");
        } catch (e: any) { log.errors.push(`model ${l.id}: ${e.message}`); }
        done++;
        continue;
      }
      if (process.env.API_FOOTBALL_PLAN !== "paid") continue; // free plan can't read current-season history
      const cur = await api<ApiFixture>("/fixtures", { league: l.id, season: l.season });
      await storeHistory(cur.response);
      const { count } = await db().from("fixtures").select("id", { count: "exact", head: true }).eq("league_id", l.id).eq("season", l.season - 1);
      if (!count) {
        try { const prev = await api<ApiFixture>("/fixtures", { league: l.id, season: l.season - 1 }); await storeHistory(prev.response); }
        catch (e: any) { log.errors.push(`previous season ${l.id}: ${e.message}`); }
      }
      must(await db().from("leagues").update({ results_synced_at: new Date().toISOString() }).eq("id", l.id), "mark synced");
      await fitAndStore(l.id);
      done++;
    }
    log.steps.push(`results: ${done}/${stale.length} stale leagues refreshed and refitted`);
  });

  // 3. Odds (one bookmaker, paginated per date). Capped pages to protect the daily quota.
  if (want("odds")) await step("odds", async () => {
    const known = new Set((must(await db().from("fixtures").select("id").gte("kickoff", new Date(Date.now() - 3 * 3600e3).toISOString()).limit(5000), "fx") as any[]).map((r) => r.id));
    let rows = 0;
    for (const d of dates.slice(1)) {
      for (let page = 1; page <= env.oddsMaxPages(); page++) {
        if (left() < 15_000) { log.done = false; break; }
        const { response, paging } = await api<ApiOdds>("/odds", { date: d, bookmaker: env.oddsBookmakerId(), page });
        const out: object[] = [];
        for (const o of response) {
          if (!known.has(o.fixture.id)) continue;
          for (const bm of o.bookmakers) for (const bet of bm.bets) for (const v of bet.values) {
            const m = mapApiOdd(bet.name, v.value);
            const price = Number(v.odd);
            if (m && price > 1) out.push({ fixture_id: o.fixture.id, bookmaker: bm.name, market: m.market, selection: m.sel, price, updated_at: new Date().toISOString() });
          }
        }
        await upsertChunks("odds", out, "fixture_id,bookmaker,market,selection");
        rows += out.length;
        if (page >= paging.total) break;
      }
    }
    log.steps.push(`odds: ${rows} prices stored`);
  });

  // 4. Injuries / suspensions reported for the synced dates.
  if (want("injuries")) await step("injuries", async () => {
    const known = new Set((must(await db().from("fixtures").select("id").gte("kickoff", new Date(Date.now() - 3 * 3600e3).toISOString()).limit(5000), "fx") as any[]).map((r) => r.id));
    let n = 0;
    for (const d of dates.slice(1)) {
      if (left() < 15_000) { log.done = false; break; }
      const { response } = await api<ApiInjury>("/injuries", { date: d });
      const rows = response.filter((i) => known.has(i.fixture.id)).map((i) => ({ fixture_id: i.fixture.id, team_id: i.team.id, player: i.player.name, type: i.player.type, reason: i.player.reason }));
      const dedup = [...new Map(rows.map((r) => [`${r.fixture_id}|${r.team_id}|${r.player}`, r])).values()];
      await upsertChunks("injuries", dedup, "fixture_id,team_id,player");
      n += dedup.length;
    }
    log.steps.push(`injuries: ${n} stored`);
  });

  // 5. Settle open legs and slips. Refresh any open-leg fixture that kicked off >2h ago but isn't final yet.
  if (want("settle")) await step("settle", async () => {
    const legs = must(await db().from("legs").select("id,slip_id,fixture_id,market,selection,fixtures(status,home_goals,away_goals,kickoff)").eq("status", "open").limit(1000), "legs") as any[];
    const stale = legs.filter((l) => !FINISHED.has(l.fixtures.status) && !VOID.has(l.fixtures.status) && Date.now() - new Date(l.fixtures.kickoff).getTime() > 2 * 3600e3).map((l) => l.fixture_id);
    const ids = [...new Set(stale)];
    for (let i = 0; i < ids.length; i += 20) {
      if (left() < 15_000) { log.done = false; break; }
      const { response } = await api<ApiFixture>("/fixtures", { ids: ids.slice(i, i + 20).join("-") });
      await storeHistory(response);
    }
    const fresh = must(await db().from("legs").select("id,slip_id,market,selection,fixtures(status,home_goals,away_goals,home_ht,away_ht)").eq("status", "open").limit(1000), "legs") as any[];
    let settled = 0;
    const slipIds = new Set<number>();
    for (const l of fresh) {
      const f = l.fixtures;
      let status: string | null = null;
      if (VOID.has(f.status)) status = "void";
      else if (FINISHED.has(f.status) && f.home_goals != null) status = settle(l.market, l.selection, f.home_goals, f.away_goals, f.home_ht, f.away_ht);
      if (status) { must(await db().from("legs").update({ status }).eq("id", l.id), "settle leg"); settled++; slipIds.add(l.slip_id); }
    }
    for (const id of slipIds) await settleSlip(id);
    const calls = await settleCalls();
    log.steps.push(`settle: ${settled} legs, ${calls} calls settled`);
  });

  // 6. Log the app's calls for upcoming matches (updated until kickoff), for the track record.
  if (want("calls")) await step("calls", async () => {
    const n = await logCalls(await fixturesWindow());
    log.steps.push(`calls: ${n} logged for upcoming matches`);
  });

  log.apiCalls = usage.calls;
  log.remainingToday = usage.remainingToday;
  return log;
}

export async function settleSlip(id: number) {
  const slip = must(await db().from("slips").select("id,stake,legs(status,price)").eq("id", id).single(), "slip") as any;
  const legs = slip.legs as { status: string; price: number | null }[];
  if (legs.some((l) => l.status === "lost")) {
    must(await db().from("slips").update({ status: "lost", payout: 0 }).eq("id", id), "slip lost");
  } else if (legs.every((l) => l.status === "won" || l.status === "void")) {
    const live = legs.filter((l) => l.status === "won");
    if (!live.length) { must(await db().from("slips").update({ status: "void", payout: slip.stake }).eq("id", id), "slip void"); return; }
    const odds = live.reduce((a, l) => a * (Number(l.price) || 1), 1);
    must(await db().from("slips").update({ status: "won", payout: Number(slip.stake) * odds }).eq("id", id), "slip won");
  }
}
