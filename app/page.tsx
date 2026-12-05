import Link from "next/link";
import { env } from "@/lib/env.ts";
import { settle } from "@/lib/markets.ts";
import { fixturesForDay, predictMany, type Prediction } from "@/lib/predict.ts";
import type { CallOption } from "@/lib/calls.ts";
import { SyncButton } from "@/components/SyncButton.tsx";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const FINISHED = ["FT", "AET", "PEN"];

function TierChip({ t }: { t: CallOption["tier"] }) {
  return <span className={`tier ${t.split(" ")[0]}`}>{t}</span>;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ d?: string; tier?: string; league?: string }> }) {
  const sp = await searchParams;
  const tz = env.timezone();
  const fmtDay = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const days = [-1, 0, 1, 2].map((i) => fmtDay.format(new Date(Date.now() + i * 864e5)));
  const day = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : days[1];
  const label = (d: string, i: number) => ["Yesterday", "Today", "Tomorrow"][i] ?? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  let preds: Prediction[] = [];
  let error = "";
  try { preds = await predictMany(await fixturesForDay(day, tz)); } catch (e: any) { error = e.message; }

  const fmtTime = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const q = (o: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ d: day, tier: sp.tier, league: sp.league, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/?${s}`;
  };

  // Today's calls: headline call of every upcoming, rated match
  const upcoming = preds.filter((p) => p.main && !p.started);
  const bankers = upcoming.filter((p) => p.main!.tier === "Banker").sort((a, b) => b.main!.p - a.main!.p);
  const strong = upcoming.filter((p) => p.main!.tier === "Strong").sort((a, b) => b.main!.p - a.main!.p);
  const value = upcoming.flatMap((p) => p.options.filter((o) => o.value).map((o) => ({ p, o }))).sort((a, b) => b.o.p - a.o.p).slice(0, 8);

  let shown = preds;
  if (sp.league) shown = shown.filter((p) => String(p.fixture.league_id) === sp.league);
  if (sp.tier === "banker") shown = shown.filter((p) => p.main?.tier === "Banker");
  if (sp.tier === "strong") shown = shown.filter((p) => p.main && (p.main.tier === "Banker" || p.main.tier === "Strong"));
  const groups = new Map<number, Prediction[]>();
  for (const p of shown) groups.set(p.fixture.league_id, [...(groups.get(p.fixture.league_id) ?? []), p]);

  const CallList = ({ title, items, note }: { title: string; items: { p: Prediction; o: CallOption }[]; note: string }) => (
    <section className="card">
      <h3>{title} <span className="small mute" style={{ fontFamily: "var(--font-body)", fontWeight: 400 }}>{note}</span></h3>
      {!items.length && <p className="small mute">None today.</p>}
      <ol>
        {items.map(({ p, o }) => (
          <li key={`${p.fixture.id}${o.market}${o.sel}`}>
            <Link href={`/match/${p.fixture.id}`}>
              <span className="what">{o.label}</span>
              <span className="pp num">{pct(o.p)}<small>odds ≥ {o.minOdds.toFixed(2)}</small></span>
              <span className="who">{fmtTime.format(new Date(p.fixture.kickoff))} · {p.fixture.home.name} v {p.fixture.away.name}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );

  return (
    <>
      <nav className="days" aria-label="Day">
        {days.map((d, i) => <Link key={d} href={q({ d })} aria-current={d === day ? "page" : undefined}>{label(d, i)}</Link>)}
      </nav>
      <div className="bar">
        <div className="filters" aria-label="Filter">
          <Link href={q({ tier: undefined })} aria-current={!sp.tier}>All matches</Link>
          <Link href={q({ tier: "strong" })} aria-current={sp.tier === "strong"}>Strong calls</Link>
          <Link href={q({ tier: "banker" })} aria-current={sp.tier === "banker"}>Bankers</Link>
          {sp.league && <Link href={q({ league: undefined })}>All leagues</Link>}
        </div>
        <SyncButton />
      </div>

      {error && <p className="note">Couldn&apos;t load fixtures: {error}. If this mentions a missing column or table, run supabase/migration-002-calls.sql.</p>}
      {!error && !preds.length && <div className="card"><h2 style={{ fontSize: 24 }}>No fixtures stored for this day</h2><p className="mute">Press <b>Sync data</b>. The free API plan only covers yesterday to tomorrow.</p></div>}

      {upcoming.length > 0 && !sp.tier && !sp.league && (
        <>
          <h2 style={{ fontSize: 30, margin: "8px 0 4px" }}>{day === days[1] ? "Today's calls" : `Calls for ${label(day, days.indexOf(day))}`}</h2>
          <p className="small mute" style={{ margin: "0 0 10px" }}>The model&apos;s headline pick for each match. &quot;Odds ≥&quot; is the lowest SportyBet price worth taking.</p>
          <div className="calls">
            <CallList title="Bankers" note="75%+" items={bankers.map((p) => ({ p, o: p.main! }))} />
            <CallList title="Strong" note="62–75%" items={strong.map((p) => ({ p, o: p.main! }))} />
            <CallList title="Value" note="priced above the model" items={value} />
          </div>
        </>
      )}

      {[...groups].map(([lid, list]) => (
        <section className="league card" key={lid} style={{ padding: 0 }}>
          <h2 style={{ padding: "14px 12px 4px" }}>
            {list[0].fixture.league.logo && <img src={list[0].fixture.league.logo} alt="" />}
            <Link href={q({ league: String(lid) })} style={{ textDecoration: "none" }}>{list[0].fixture.league.name}</Link>
            <span className="small mute" style={{ fontFamily: "var(--font-body)" }}>{list[0].fixture.league.country}</span>
          </h2>
          {list.map((p) => {
            const f = p.fixture, done = FINISHED.includes(f.status);
            const result = done && p.main && f.home_goals != null ? settle(p.main.market, p.main.sel, f.home_goals, f.away_goals!, f.home_ht, f.away_ht) : null;
            return (
              <Link className="mc" key={f.id} href={`/match/${f.id}`}>
                <span className="num mute">{done ? "FT" : p.started ? "Live" : fmtTime.format(new Date(f.kickoff))}</span>
                <span className="teams">
                  <span className="team">{f.home.logo && <img src={f.home.logo} alt="" />}{f.home.name}{(done || p.started) && f.home_goals != null && <b className="num" style={{ marginLeft: "auto" }}>{f.home_goals}</b>}</span>
                  <span className="team">{f.away.logo && <img src={f.away.logo} alt="" />}{f.away.name}{(done || p.started) && f.away_goals != null && <b className="num" style={{ marginLeft: "auto" }}>{f.away_goals}</b>}</span>
                </span>
                <span className="ps num">{p.rated ? `${p.score.h}–${p.score.a}` : "–"}<small>predicted</small></span>
                <span className="call">
                  {p.main ? <>
                    <b>{p.main.label}</b>
                    <span className="num">{pct(p.main.p)} <TierChip t={p.main.tier} />{result && <> <span className={`res ${result}`}>{result === "won" ? "✓ landed" : "✗ missed"}</span></>}</span>
                  </> : <span className="small mute">Not enough data</span>}
                </span>
              </Link>
            );
          })}
        </section>
      ))}
    </>
  );
}
