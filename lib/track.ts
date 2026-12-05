// The app's own track record: every call is logged before kickoff and graded after full time,
// whether or not you bet on it. This is how you learn which kinds of call to trust.
import { db, must, upsertChunks } from "./db.ts";
import { settle } from "./markets.ts";
import { FIXTURE_SELECT, predictMany, type FixtureRow } from "./predict.ts";

const FINISHED = ["FT", "AET", "PEN"];
const VOID = ["CANC", "ABD", "AWD", "WO"];

export async function fixturesWindow(): Promise<FixtureRow[]> {
  const now = new Date();
  return must(await db().from("fixtures").select(FIXTURE_SELECT)
    .gt("kickoff", now.toISOString()).lt("kickoff", new Date(now.getTime() + 3 * 864e5).toISOString())
    .eq("status", "NS").limit(1000), "upcoming fixtures") as any as FixtureRow[];
}

/** Replace the open calls for each upcoming, rated fixture with the latest numbers. Locked at kickoff. */
export async function logCalls(fixtures: FixtureRow[]): Promise<number> {
  const preds = (await predictMany(fixtures)).filter((p) => p.rated && !p.started && p.main);
  if (!preds.length) return 0;
  const ids = preds.map((p) => p.fixture.id);
  must(await db().from("calls").delete().in("fixture_id", ids).eq("status", "open"), "clear open calls");
  const rows = preds.flatMap((p) => [p.main!, ...p.more].map((o) => ({
    fixture_id: p.fixture.id, market: o.market, selection: o.sel, label: o.label, sporty: o.sporty,
    prob: o.p, tier: o.tier, min_odds: o.minOdds, is_main: o === p.main, updated_at: new Date().toISOString(),
  })));
  await upsertChunks("calls", rows, "fixture_id,market,selection");
  return rows.length;
}

export async function settleCalls(): Promise<number> {
  const open = must(await db().from("calls").select("id,market,selection,fixtures(status,home_goals,away_goals,home_ht,away_ht)").eq("status", "open").limit(3000), "open calls") as any[];
  let n = 0;
  for (const c of open) {
    const f = c.fixtures;
    let status: string | null = null;
    if (VOID.includes(f.status)) status = "void";
    else if (FINISHED.includes(f.status) && f.home_goals != null) status = settle(c.market, c.selection, f.home_goals, f.away_goals, f.home_ht, f.away_ht);
    if (status) { must(await db().from("calls").update({ status, settled_at: new Date().toISOString() }).eq("id", c.id), "settle call"); n++; }
  }
  return n;
}

export interface Bucket { key: string; n: number; won: number; avgP: number }

function bucket(rows: any[], key: (r: any) => string): Bucket[] {
  const m = new Map<string, Bucket>();
  for (const r of rows) {
    const k = key(r);
    const b = m.get(k) ?? { key: k, n: 0, won: 0, avgP: 0 };
    b.n++; b.won += r.status === "won" ? 1 : 0; b.avgP += Number(r.prob);
    m.set(k, b);
  }
  return [...m.values()].map((b) => ({ ...b, avgP: b.avgP / b.n })).sort((a, b) => b.n - a.n);
}

export async function trackRecord() {
  const rows = must(await db().from("calls")
    .select("id,market,selection,label,prob,tier,is_main,status,settled_at,fixture:fixtures(kickoff,home_goals,away_goals,home:teams!fixtures_home_id_fkey(name),away:teams!fixtures_away_id_fkey(name),league:leagues(name))")
    .in("status", ["won", "lost"]).order("settled_at", { ascending: false }).limit(3000), "track record") as any[];
  const main = rows.filter((r) => r.is_main);
  const order = ["Banker", "Strong", "Lean", "Long shot"];
  return {
    main: { n: main.length, won: main.filter((r) => r.status === "won").length },
    byTier: bucket(main, (r) => r.tier).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)),
    byCall: bucket(rows, (r) => r.label.replace(/^.+ (to win|or draw)$/, (_: string, s: string) => (s === "to win" ? "Team to win" : "Team or draw"))),
    byLeague: bucket(main, (r) => r.fixture.league.name),
    recent: main.slice(0, 25),
  };
}
