import Link from "next/link";
import { env } from "@/lib/env.ts";
import { fixturesForDay, predictMany, type Prediction } from "@/lib/predict.ts";
import { SyncButton } from "@/components/SyncButton.tsx";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 100)}`;

export default async function Home({ searchParams }: { searchParams: Promise<{ d?: string; value?: string; league?: string }> }) {
  const sp = await searchParams;
  const tz = env.timezone();
  const fmtDay = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const days = [-1, 0, 1, 2].map((i) => fmtDay.format(new Date(Date.now() + i * 864e5)));
  const day = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : days[1];
  const label = (d: string, i: number) => ["Yesterday", "Today", "Tomorrow"][i] ?? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  let preds: Prediction[] = [];
  let error = "";
  try { preds = await predictMany(await fixturesForDay(day, tz)); } catch (e: any) { error = e.message; }

  const leagues = [...new Map(preds.map((p) => [p.fixture.league_id, p.fixture.league.name])).entries()];
  let shown = preds;
  if (sp.league) shown = shown.filter((p) => String(p.fixture.league_id) === sp.league);
  if (sp.value) shown = shown.filter((p) => p.best);
  const groups = new Map<number, Prediction[]>();
  for (const p of shown) groups.set(p.fixture.league_id, [...(groups.get(p.fixture.league_id) ?? []), p]);

  const fmtTime = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const q = (o: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ d: day, value: sp.value, league: sp.league, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/?${s}`;
  };

  return (
    <>
      <nav className="days" aria-label="Day">
        {days.map((d, i) => <Link key={d} href={q({ d })} aria-current={d === day ? "page" : undefined}>{label(d, i)}</Link>)}
      </nav>
      <div className="bar">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Link className="btn" href={q({ value: sp.value ? undefined : "1" })} aria-pressed={!!sp.value}>{sp.value ? "✓ Value only" : "Value only"}</Link>
          {sp.league && <Link className="btn" href={q({ league: undefined })}>All leagues</Link>}
          <span className="small mute">{shown.length} matches · times in {tz}</span>
        </div>
        <SyncButton />
      </div>

      {error && <p className="note">Couldn&apos;t load fixtures: {error}. Check your environment variables and that the schema was run.</p>}
      {!error && !preds.length && <div className="card"><h2 style={{ fontSize: 24 }}>No fixtures stored for this day</h2><p className="mute">Press <b>Sync data</b> to pull fixtures, results, odds and injuries from API-Football. The first sync also fits the model for each league.</p></div>}

      {[...groups].map(([lid, list]) => (
        <section className="league card" key={lid} style={{ padding: 0 }}>
          <h2 style={{ padding: "14px 12px 0" }}>
            {list[0].fixture.league.logo && <img src={list[0].fixture.league.logo} alt="" />}
            <Link href={q({ league: String(lid) })} style={{ textDecoration: "none" }}>{list[0].fixture.league.name}</Link>
            <span className="small mute" style={{ fontFamily: "var(--font-body)" }}>{list[0].fixture.league.country}</span>
          </h2>
          {list.map((p) => {
            const f = p.fixture, l = (k: string, s: string) => p.lines.find((x) => x.market === k && x.sel === s)!.final;
            const H = l("1X2", "1"), D = l("1X2", "X"), A = l("1X2", "2");
            const done = ["FT", "AET", "PEN"].includes(f.status);
            return (
              <Link className="fx" key={f.id} href={`/match/${f.id}`}>
                <span className="num mute">{done ? "FT" : fmtTime.format(new Date(f.kickoff))}</span>
                <span className="teams">
                  <span className="team">{f.home.logo && <img src={f.home.logo} alt="" />}{f.home.name}{done && <b className="num" style={{ marginLeft: "auto" }}>{f.home_goals}</b>}</span>
                  <span className="team">{f.away.logo && <img src={f.away.logo} alt="" />}{f.away.name}{done && <b className="num" style={{ marginLeft: "auto" }}>{f.away_goals}</b>}</span>
                </span>
                <span className="prob">
                  <span className="pct num"><span>1 {pct(H)}</span><span>X {pct(D)}</span><span>2 {pct(A)}</span></span>
                  <span className="split"><i className="h" style={{ width: `${H * 100}%` }} /><i className="d" style={{ width: `${D * 100}%` }} /><i className="a" style={{ width: `${A * 100}%` }} /></span>
                </span>
                <span className="val" style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {p.best && <span className="badge">{p.best.label.replace(/^.*· /, "")} +{(p.best.edge! * 100).toFixed(0)}%</span>}
                  {p.research && <span className="badge dim">researched</span>}
                  {!p.rated && <span className="badge warn">no model yet</span>}
                </span>
              </Link>
            );
          })}
        </section>
      ))}
      {leagues.length > 1 && !sp.league && <p className="small mute">Tip: click a league name to show only that league.</p>}
    </>
  );
}
