import Link from "next/link";
import { notFound } from "next/navigation";
import { env } from "@/lib/env.ts";
import { fixtureById, predictMany } from "@/lib/predict.ts";
import { MarketsTable } from "@/components/MarketsTable.tsx";
import { ResearchPanel } from "@/components/ResearchPanel.tsx";

export const dynamic = "force-dynamic";

export default async function Match({ params }: { params: Promise<{ id: string }> }) {
  const f = await fixtureById(Number((await params).id));
  if (!f) notFound();
  const [p] = await predictMany([f], true);
  const tz = env.timezone();
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(f.kickoff));
  const g = (k: string, s: string) => p.lines.find((l) => l.market === k && l.sel === s)!.final;
  const H = g("1X2", "1"), D = g("1X2", "X"), A = g("1X2", "2");
  const max = Math.max(...p.matrix.slice(0, 6).flatMap((r) => r.slice(0, 6)));
  const top = p.matrix.flatMap((r, i) => r.map((v, j) => ({ i, j, v }))).sort((a, b) => b.v - a.v).slice(0, 6);
  const started = f.status !== "NS" && f.status !== "TBD";
  const homeInj = p.injuries.filter((i) => i.team_id === f.home_id), awayInj = p.injuries.filter((i) => i.team_id === f.away_id);

  return (
    <>
      <p style={{ marginTop: 16 }}><Link href="/" className="small">← Fixtures</Link> <span className="small mute">· {f.league.name} · {when}{f.venue ? ` · ${f.venue}` : ""}</span></p>
      <div className="mhead">
        <h1>{f.home.name}</h1>
        <div className="mid num">{started && f.home_goals != null ? `${f.home_goals} – ${f.away_goals}` : `xG ${p.lh.toFixed(2)} – ${p.la.toFixed(2)}`}</div>
        <h1 className="away">{f.away.name}</h1>
      </div>
      <div className="bigsplit" role="img" aria-label={`Home ${(H * 100).toFixed(0)}%, draw ${(D * 100).toFixed(0)}%, away ${(A * 100).toFixed(0)}%`}>
        <div style={{ flexBasis: `${H * 100}%`, background: "var(--pitch)" }}>{H > 0.1 && `1 · ${(H * 100).toFixed(0)}%`}</div>
        <div style={{ flexBasis: `${D * 100}%`, background: "var(--draw)" }}>{D > 0.1 && `X · ${(D * 100).toFixed(0)}%`}</div>
        <div style={{ flexBasis: `${A * 100}%`, background: "var(--red)" }}>{A > 0.1 && `2 · ${(A * 100).toFixed(0)}%`}</div>
      </div>
      <p className="small mute" style={{ marginTop: 8 }}>
        Rating confidence {(p.confidence * 100).toFixed(0)}%{!p.rated && " · no model yet: one or both teams have no rating in this competition, so only the bookmaker\u2019s view is shown"}
        {p.research && ` · research applied (baseline xG ${p.baseLh.toFixed(2)} – ${p.baseLa.toFixed(2)})`}
      </p>

      <div className="grid2">
        <section className="card">
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>Score probabilities</h2>
          <div className="scores">
            <span className="ax" />{[0, 1, 2, 3, 4, 5].map((j) => <span key={j} className="ax">{j}</span>)}
            {[0, 1, 2, 3, 4, 5].map((i) => [
              <span key={`r${i}`} className="ax">{i}</span>,
              ...[0, 1, 2, 3, 4, 5].map((j) => { const v = p.matrix[i][j], a = v / max; return <span key={`${i}-${j}`} title={`${i}-${j}: ${(v * 100).toFixed(1)}%`} style={{ background: `rgba(13,107,58,${(0.08 + a * 0.92).toFixed(2)})`, color: a > 0.5 ? "#fff" : undefined }}>{v >= 0.005 ? (v * 100).toFixed(0) : ""}</span>; }),
            ])}
          </div>
          <p className="small mute">Rows: {f.home.name} goals. Columns: {f.away.name} goals. Model only (before market blend).</p>
        </section>
        <section className="card">
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>Most likely scores</h2>
          <table><tbody>{top.map((t) => <tr key={`${t.i}${t.j}`}><td>{t.i} – {t.j}</td><td className="num">{(t.v * 100).toFixed(1)}%</td></tr>)}</tbody></table>
          <h3 style={{ fontSize: 18, margin: "14px 0 6px" }}>Injury feed</h3>
          {!p.injuries.length && <p className="small mute">None reported by API-Football for this fixture.</p>}
          {homeInj.length > 0 && <p className="small"><b>{f.home.name}:</b> {homeInj.map((i) => `${i.player} (${i.reason})`).join(", ")}</p>}
          {awayInj.length > 0 && <p className="small"><b>{f.away.name}:</b> {awayInj.map((i) => `${i.player} (${i.reason})`).join(", ")}</p>}
        </section>
      </div>

      <section className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 22, marginBottom: 8 }}>Markets</h2>
        <MarketsTable rated={p.rated} lines={p.lines} fixture={{ id: f.id, match: `${f.home.name} vs ${f.away.name}`, league: f.league.name, kickoff: f.kickoff }} />
      </section>

      <ResearchPanel fixtureId={f.id} research={p.research as any} home={f.home.name} away={f.away.name} started={started} />
    </>
  );
}
