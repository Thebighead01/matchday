// Assembles everything known about a fixture into priced markets.
import { db, must } from "./db.ts";
import { env } from "./env.ts";
import { MARKETS, MARKET_KEYS, type MarketKey } from "./markets.ts";
import { blendWithMarket, confidence, edge, expectedGoals, kellyStake, marketProbs, predictedScore, scoreMatrix, type Probs, type TeamRating } from "./model.ts";
import { buildOptions, mainCall, moreOptions, type CallOption } from "./calls.ts";
import { buildAnalysis, type Analysis } from "./analysis.ts";

export interface ResearchResult {
  summary: string;
  home_attack: number; home_defence: number; away_attack: number; away_defence: number;
  key_absences: { team: "home" | "away"; player: string; status: string; impact: "high" | "medium" | "low" }[];
  factors: { factor: string; favours: "home" | "away" | "neither"; detail: string }[];
  confidence: "low" | "medium" | "high";
  lean: string;
  sources: { title: string; url: string }[];
}

export interface FixtureRow {
  id: number; league_id: number; season: number; kickoff: string; status: string;
  home_id: number; away_id: number; home_goals: number | null; away_goals: number | null; home_ht?: number | null; away_ht?: number | null; round: string | null; venue: string | null;
  home: { name: string; logo: string }; away: { name: string; logo: string }; league: { name: string; country: string; logo: string };
}

export interface MarketLine {
  market: MarketKey; sel: string; label: string;
  model: number; final: number; fair: number;
  bookPrice: number | null; myPrice: number | null; price: number | null;
  edge: number | null; kelly: number;
}

export interface Prediction {
  fixture: FixtureRow;
  lh: number; la: number; baseLh: number; baseLa: number;
  confidence: number; rated: boolean;
  matrix: number[][];
  lines: MarketLine[];
  best: MarketLine | null;
  research: (ResearchResult & { created_at: string }) | null;
  injuries: { team_id: number; player: string; type: string; reason: string }[];
  score: { h: number; a: number; p: number };
  options: CallOption[];      // every call, most likely first (empty without a model)
  main: CallOption | null;    // the headline call
  more: CallOption[];         // other options worth showing
  analysis: Analysis | null;  // only with detail
  started: boolean;
}

const clamp = (x: number) => Math.min(1.25, Math.max(0.75, Number(x) || 1));

export const FIXTURE_SELECT = "id,league_id,season,kickoff,status,home_id,away_id,home_goals,away_goals,home_ht,away_ht,round,venue,home:teams!fixtures_home_id_fkey(name,logo),away:teams!fixtures_away_id_fkey(name,logo),league:leagues(name,country,logo)";

export async function predictMany(fixtures: FixtureRow[], withDetail = false): Promise<Prediction[]> {
  if (!fixtures.length) return [];
  const ids = fixtures.map((f) => f.id);
  const leagueIds = [...new Set(fixtures.map((f) => f.league_id))];
  const teamIds = [...new Set(fixtures.flatMap((f) => [f.home_id, f.away_id]))];

  const [params, ratings, odds, mine, research, injuries, stats] = await Promise.all([
    db().from("league_params").select("*").in("league_id", leagueIds),
    db().from("ratings").select("*").in("league_id", leagueIds).in("team_id", teamIds),
    db().from("odds").select("fixture_id,market,selection,price,bookmaker").in("fixture_id", ids),
    db().from("my_odds").select("fixture_id,market,selection,price").in("fixture_id", ids),
    db().from("research").select("fixture_id,result,created_at").in("fixture_id", ids).order("created_at", { ascending: false }),
    withDetail ? db().from("injuries").select("fixture_id,team_id,player,type,reason").in("fixture_id", ids) : Promise.resolve({ data: [], error: null }),
    withDetail ? db().from("team_stats").select("league_id,team_id,fd_name,hist").in("league_id", leagueIds).in("team_id", teamIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const ST = new Map((must(stats as any, "team stats") as any[]).map((t) => [`${t.league_id}|${t.team_id}`, t]));
  const P = new Map((must(params, "params") as any[]).map((p) => [p.league_id, p]));
  const R = new Map((must(ratings, "ratings") as any[]).map((r) => [`${r.league_id}|${r.team_id}`, { attack: +r.attack, defence: +r.defence, games: +r.games } as TeamRating]));
  const O = new Map<number, Partial<Record<MarketKey, Record<string, number>>>>();
  for (const o of must(odds, "odds") as any[]) {
    const m = O.get(o.fixture_id) ?? {};
    (m[o.market as MarketKey] ??= {})[o.selection] = +o.price;
    O.set(o.fixture_id, m);
  }
  const M = new Map<number, Partial<Record<MarketKey, Record<string, number>>>>();
  for (const o of must(mine, "my odds") as any[]) {
    const m = M.get(o.fixture_id) ?? {};
    (m[o.market as MarketKey] ??= {})[o.selection] = +o.price;
    M.set(o.fixture_id, m);
  }
  const RS = new Map<number, any>();
  for (const r of must(research, "research") as any[]) if (!RS.has(r.fixture_id)) RS.set(r.fixture_id, { ...r.result, created_at: r.created_at });
  const INJ = new Map<number, any[]>();
  for (const i of (must(injuries as any, "injuries") as any[])) { const a = INJ.get(i.fixture_id) ?? []; a.push(i); INJ.set(i.fixture_id, a); }

  const w = env.marketBlend();
  return fixtures.map((f) => {
    const p = P.get(f.league_id);
    const home = R.get(`${f.league_id}|${f.home_id}`), away = R.get(`${f.league_id}|${f.away_id}`);
    const base = p ? expectedGoals({ mu: +p.mu, homeAdv: +p.home_adv }, home, away) : { lh: 1.45, la: 1.15 };
    const rs = RS.get(f.id) as Prediction["research"];
    let { lh, la } = base;
    if (rs) {
      lh *= clamp(rs.home_attack) * clamp(rs.away_defence);
      la *= clamp(rs.away_attack) * clamp(rs.home_defence);
    }
    const rho = p ? +p.rho : -0.1;
    const matrix = scoreMatrix(lh, la, rho);
    const model = marketProbs(matrix, p?.h1_share != null ? +p.h1_share : 0.45);
    const book = O.get(f.id) ?? {};
    // Without ratings for both teams there is no real model: show the market's view and no edges.
    const started = !["NS", "TBD"].includes(f.status) || new Date(f.kickoff).getTime() <= Date.now();
    const rated = !!(p && home && away);
    const priceable = rated && !started;
    const final: Probs = blendWithMarket(model, book, rated ? w : 1);
    const my = M.get(f.id) ?? {};
    const lines: MarketLine[] = [];
    for (const key of MARKET_KEYS) for (const s of MARKETS[key].sels) {
      const pm = model[key][s.sel], pf = final[key][s.sel];
      const bookPrice = book[key]?.[s.sel] ?? null, myPrice = my[key]?.[s.sel] ?? null;
      const price = myPrice ?? bookPrice;
      lines.push({
        market: key, sel: s.sel, label: `${MARKETS[key].name} · ${s.label}`,
        model: pm, final: pf, fair: 1 / pf, bookPrice, myPrice, price,
        edge: priceable && price ? edge(pf, price) : null, kelly: priceable && price ? kellyStake(pf, price) : 0,
      });
    }
    const priced = lines.filter((l) => l.edge != null && l.edge > 0.02);
    const best = [...priced].sort((a, b) => b.edge! - a.edge!)[0] ?? null;
    const options = rated ? buildOptions(lines, f.home.name, f.away.name) : [];
    const main = mainCall(options);
    const inj = INJ.get(f.id) ?? [];
    let analysis: Analysis | null = null;
    if (withDetail) {
      const hs = ST.get(`${f.league_id}|${f.home_id}`), as = ST.get(`${f.league_id}|${f.away_id}`);
      analysis = buildAnalysis(
        { name: f.home.name, fd: hs?.fd_name ?? null, hist: hs?.hist ?? [] },
        { name: f.away.name, fd: as?.fd_name ?? null, hist: as?.hist ?? [] },
        `${f.season}-07-01`,
        inj.map((i: any) => ({ side: i.team_id === f.home_id ? "home" : "away", player: i.player, type: i.type ?? "", reason: i.reason ?? "" })),
      );
    }
    return {
      fixture: f, lh, la, baseLh: base.lh, baseLa: base.la,
      confidence: confidence(home, away), rated,
      matrix: withDetail ? matrix : [], lines, best, research: rs ?? null, injuries: inj,
      score: predictedScore(matrix), options, main, more: moreOptions(options, main), analysis, started,
    };
  });
}

export async function fixturesForDay(day: string, tz: string): Promise<FixtureRow[]> {
  // day is YYYY-MM-DD in the user's timezone; widen by a day each side then filter locally.
  const start = new Date(`${day}T00:00:00Z`).getTime() - 864e5, end = start + 3 * 864e5;
  const rows = must(await db().from("fixtures").select(FIXTURE_SELECT).gte("kickoff", new Date(start).toISOString()).lt("kickoff", new Date(end).toISOString()).order("kickoff").limit(2000), "fixtures") as any as FixtureRow[];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return rows.filter((r) => fmt.format(new Date(r.kickoff)) === day);
}

export async function fixtureById(id: number): Promise<FixtureRow | null> {
  const r = await db().from("fixtures").select(FIXTURE_SELECT).eq("id", id).maybeSingle();
  return (must(r, "fixture") as any) ?? null;
}
