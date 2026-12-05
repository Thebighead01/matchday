import { db, must } from "@/lib/db.ts";
import { env } from "@/lib/env.ts";
import { SlipActions } from "@/components/SlipActions.tsx";
import { SyncButton } from "@/components/SyncButton.tsx";

export const dynamic = "force-dynamic";

const naira = (x: number) => `₦${Math.round(x).toLocaleString()}`;

export default async function Tracker() {
  let slips: any[] = [];
  let error = "";
  try {
    slips = must(await db().from("slips")
      .select("id,created_at,stake,total_odds,booking_code,status,payout,legs(id,label,status,model_prob,price,fixture:fixtures(kickoff,home_goals,away_goals,home:teams!fixtures_home_id_fkey(name),away:teams!fixtures_away_id_fkey(name)))")
      .order("created_at", { ascending: false }).limit(300), "slips") as any[];
  } catch (e: any) { error = e.message; }

  const settled = slips.filter((s) => s.status !== "open");
  const staked = settled.reduce((a, s) => a + Number(s.stake), 0);
  const returned = settled.reduce((a, s) => a + Number(s.payout || 0), 0);
  const pnl = returned - staked;
  const legs = slips.flatMap((s) => s.legs).filter((l: any) => l.status === "won" || l.status === "lost");
  const buckets = [[0, 0.4], [0.4, 0.55], [0.55, 0.7], [0.7, 0.85], [0.85, 1.01]].map(([lo, hi]) => {
    const b = legs.filter((l: any) => l.model_prob >= lo && l.model_prob < hi);
    return { lo, hi, n: b.length, pred: b.reduce((a: number, l: any) => a + Number(l.model_prob), 0) / (b.length || 1), hit: b.filter((l: any) => l.status === "won").length / (b.length || 1) };
  });
  const tz = env.timezone();
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <div className="bar" style={{ marginTop: 20 }}>
        <h1 style={{ fontSize: 36 }}>Tracker</h1>
        <SyncButton />
      </div>
      {error && <p className="note">{error}</p>}
      <div className="kpis">
        <div className="card"><span className="small mute">Profit / loss</span><b className={`num ${pnl >= 0 ? "pos" : ""}`} style={pnl < 0 ? { color: "var(--red)" } : undefined}>{pnl >= 0 ? "+" : "−"}{naira(Math.abs(pnl))}</b></div>
        <div className="card"><span className="small mute">ROI</span><b className="num">{staked ? `${((pnl / staked) * 100).toFixed(1)}%` : "–"}</b></div>
        <div className="card"><span className="small mute">Slips settled</span><b className="num">{settled.length}</b><span className="small mute">{settled.filter((s) => s.status === "won").length} won · {slips.length - settled.length} open</span></div>
        <div className="card"><span className="small mute">Legs hit rate</span><b className="num">{legs.length ? `${((legs.filter((l: any) => l.status === "won").length / legs.length) * 100).toFixed(0)}%` : "–"}</b><span className="small mute">{legs.length} legs settled</span></div>
      </div>

      <section className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 22 }}>Is the model honest?</h2>
        <p className="small mute">If the model is well calibrated, picks it rates at 70% should win about 70% of the time. You need 100+ settled legs before this means much.</p>
        <table style={{ maxWidth: 560 }}>
          <thead><tr><th>Model said</th><th>Legs</th><th>Avg predicted</th><th>Actually won</th></tr></thead>
          <tbody>{buckets.map((b) => <tr key={b.lo}><td>{Math.round(b.lo * 100)}–{Math.min(100, Math.round(b.hi * 100))}%</td><td className="num">{b.n}</td><td className="num">{b.n ? `${(b.pred * 100).toFixed(0)}%` : "–"}</td><td className="num">{b.n ? `${(b.hit * 100).toFixed(0)}%` : "–"}</td></tr>)}</tbody>
        </table>
      </section>

      {!slips.length && !error && <div className="card"><p className="mute">No slips yet. Build one from a match page and press <b>Save to tracker</b>. Results settle automatically after each sync.</p></div>}
      {slips.map((s) => (
        <section key={s.id} className="card" style={{ marginBottom: 12 }}>
          <div className="bar" style={{ margin: 0 }}>
            <div>
              <b>{s.legs.length === 1 ? "Single" : `${s.legs.length}-fold`}</b> · <span className="num">{naira(Number(s.stake))}</span>{s.total_odds && <> @ <span className="num">{Number(s.total_odds).toFixed(2)}</span></>}
              {" "}<span className={`badge ${s.status === "lost" ? "warn" : s.status === "open" ? "dim" : ""}`}>{s.status}{s.status === "won" ? ` ${naira(Number(s.payout))}` : ""}</span>
              <div className="small mute">{fmt.format(new Date(s.created_at))}</div>
            </div>
            <SlipActions id={s.id} code={s.booking_code} />
          </div>
          <table style={{ marginTop: 8 }}>
            <tbody>{s.legs.map((l: any) => (
              <tr key={l.id}>
                <td>{l.fixture.home.name} vs {l.fixture.away.name}<br /><span className="small mute">{l.label}</span></td>
                <td className="num mute">{(Number(l.model_prob) * 100).toFixed(0)}%</td>
                <td className="num">{l.price ? Number(l.price).toFixed(2) : "–"}</td>
                <td className="num">{l.fixture.home_goals != null ? `${l.fixture.home_goals}–${l.fixture.away_goals}` : ""}</td>
                <td><span className={`badge ${l.status === "lost" ? "warn" : l.status === "open" ? "dim" : ""}`}>{l.status}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      ))}
    </>
  );
}
