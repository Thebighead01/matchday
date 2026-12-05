import Link from "next/link";
import { notFound } from "next/navigation";
import { env } from "@/lib/env.ts";
import { settle } from "@/lib/markets.ts";
import { fixtureById, predictMany } from "@/lib/predict.ts";
import { MarketsTable } from "@/components/MarketsTable.tsx";
import { ResearchPanel } from "@/components/ResearchPanel.tsx";
import { AddToSlip } from "@/components/AddToSlip.tsx";

export const dynamic = "force-dynamic";
const pct = (x: number) => `${Math.round(x * 100)}%`;

function Form({ r }: { r: string[] }) {
  if (!r.length) return <span className="small mute">no data</span>;
  return <span className="form" aria-label={`Last ${r.length}: ${r.join(" ")}`}>{r.map((x, i) => <i key={i} className={x}>{x}</i>)}</span>;
}

export default async function Match({ params }: { params: Promise<{ id: string }> }) {
  const f = await fixtureById(Number((await params).id));
  if (!f) notFound();
  const [p] = await predictMany([f], true);
  const tz = env.timezone();
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(f.kickoff));
  const g = (k: string, s: string) => p.lines.find((l) => l.market === k && l.sel === s)!.final;
  const H = g("1X2", "1"), D = g("1X2", "X"), A = g("1X2", "2");
  const max = Math.max(...p.matrix.slice(0, 6).flatMap((r) => r.slice(0, 6)));
  const done = ["FT", "AET", "PEN"].includes(f.status);
  const match = `${f.home.name} vs ${f.away.name}`;
  const slipProps = { fixtureId: f.id, match, league: f.league.name, kickoff: f.kickoff };
  const graded = (m: string, s: string) => (done && f.home_goals != null ? settle(m, s, f.home_goals, f.away_goals!, f.home_ht, f.away_ht) : null);
  const mainResult = p.main ? graded(p.main.market, p.main.sel) : null;

  return (
    <>
      <p style={{ marginTop: 16 }}><Link href="/" className="small">← All matches</Link> <span className="small mute">· {f.league.name} · {when}{f.venue ? ` · ${f.venue}` : ""}</span></p>

      <div className="mhead">
        <h1>{f.home.name}</h1>
        <div className="psbig num">
          {p.rated ? `${p.score.h} – ${p.score.a}` : "–"}
          <small>{done && f.home_goals != null ? `Predicted · final ${f.home_goals}–${f.away_goals}` : "Predicted score"}</small>
        </div>
        <h1 className="away">{f.away.name}</h1>
      </div>

      <div className="bigsplit" role="img" aria-label={`${f.home.name} ${pct(H)}, draw ${pct(D)}, ${f.away.name} ${pct(A)}`}>
        <div style={{ flexBasis: `${H * 100}%`, background: "var(--pitch)" }}>{H > 0.12 && `${pct(H)}`}</div>
        <div style={{ flexBasis: `${D * 100}%`, background: "var(--draw)" }}>{D > 0.12 && `Draw ${pct(D)}`}</div>
        <div style={{ flexBasis: `${A * 100}%`, background: "var(--red)" }}>{A > 0.12 && `${pct(A)}`}</div>
      </div>

      {!p.rated && <p className="note" style={{ marginTop: 16 }}>Not enough data for a prediction on this match: one or both teams have no history in the free data. Leagues covered: England, Spain, Italy, Germany, France, Netherlands, Portugal, Turkey, Belgium, Scotland, Greece.</p>}

      {p.main && (
        <div className="grid2">
          <section className="ourcall" aria-label="Our call">
            <span className="lbl">Our call</span>
            <h2>{p.main.label}</h2>
            <div className="meta">
              <span className="big num">{pct(p.main.p)}</span>
              <span className={`tier ${p.main.tier.split(" ")[0]}`}>{p.main.tier}</span>
              {mainResult && <span className="res" style={{ color: "var(--lamp)" }}>{mainResult === "won" ? "✓ Landed" : "✗ Missed"}</span>}
            </div>
            <span className="small">Worth backing at odds of <b className="num">{p.main.minOdds.toFixed(2)}</b> or higher · SportyBet: {p.main.sporty}</span>
            {!p.started && <div><AddToSlip {...slipProps} market={p.main.market} sel={p.main.sel} label={p.main.label} sporty={p.main.sporty} p={p.main.p} price={p.main.price} /></div>}
          </section>

          <section className="card">
            <h2 style={{ fontSize: 22, marginBottom: 4 }}>More options</h2>
            <ul className="opts">
              {p.more.map((o) => {
                const r = graded(o.market, o.sel);
                return (
                  <li key={o.market + o.sel}>
                    <span>{o.label}{o.value && <> <span className="badge">value</span></>}<br /><span className="sub">odds ≥ {o.minOdds.toFixed(2)} · {o.sporty}</span></span>
                    <span className="pp num">{pct(o.p)}</span>
                    <span className={`tier ${o.tier.split(" ")[0]}`}>{o.tier}</span>
                    {r ? <span className={`res ${r}`}>{r === "won" ? "✓" : "✗"}</span> : !p.started ? <AddToSlip {...slipProps} market={o.market} sel={o.sel} label={o.label} sporty={o.sporty} p={o.p} price={o.price} /> : <span />}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      {p.analysis && (
        <section className="card analysis" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 22 }}>Analysis</h2>
          <p style={{ margin: "10px 0 0", display: "flex", gap: 16, flexWrap: "wrap" }}>
            <span>{f.home.name} <Form r={p.analysis.form.home} /></span>
            <span>{f.away.name} <Form r={p.analysis.form.away} /></span>
          </p>
          {p.analysis.bullets.length ? <ul>{p.analysis.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul> : <p className="mute">No match history stored for these teams yet.</p>}
          {p.research && <p style={{ marginTop: 10 }}><b>News check:</b> {p.research.summary}</p>}
          <p className="small mute" style={{ marginTop: 10 }}>Figures from this season and last; recent games weigh more in the model.</p>
        </section>
      )}

      <ResearchPanel fixtureId={f.id} research={p.research as any} home={f.home.name} away={f.away.name} started={p.started} />

      <details className="card" style={{ marginTop: 20 }}>
        <summary>Score grid and bookmaker odds (advanced)</summary>
        <div className="grid2">
          <section>
            <h3 style={{ fontSize: 18, marginBottom: 8 }}>Chance of each score (%)</h3>
            <div className="scores">
              <span className="ax" />{[0, 1, 2, 3, 4, 5].map((j) => <span key={j} className="ax">{j}</span>)}
              {[0, 1, 2, 3, 4, 5].map((i) => [
                <span key={`r${i}`} className="ax">{i}</span>,
                ...[0, 1, 2, 3, 4, 5].map((j) => { const v = p.matrix[i][j], a = v / max; return <span key={`${i}-${j}`} title={`${i}-${j}: ${(v * 100).toFixed(1)}%`} style={{ background: `rgba(13,107,58,${(0.08 + a * 0.92).toFixed(2)})`, color: a > 0.5 ? "#fff" : undefined }}>{v >= 0.005 ? (v * 100).toFixed(0) : ""}</span>; }),
              ])}
            </div>
            <p className="small mute">Rows: {f.home.name} goals. Columns: {f.away.name} goals. Expected goals {p.lh.toFixed(2)} – {p.la.toFixed(2)}.</p>
          </section>
          <section>
            <MarketsTable rated={p.rated} lines={p.lines} fixture={{ id: f.id, match, league: f.league.name, kickoff: f.kickoff }} />
          </section>
        </div>
      </details>
    </>
  );
}
