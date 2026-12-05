"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ResearchResult } from "@/lib/predict.ts";

const mult = (x: number) => (Math.abs(x - 1) < 0.005 ? "no change" : `${x > 1 ? "+" : ""}${((x - 1) * 100).toFixed(0)}%`);

export function ResearchPanel({ fixtureId, research, home, away, started }: { fixtureId: number; research: (ResearchResult & { created_at: string; dossier?: string }) | null; home: string; away: string; started: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function run() {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/research/${fixtureId}`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Research failed");
      router.refresh();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const team = (t: string) => (t === "home" ? home : t === "away" ? away : "Neither");
  return (
    <section className="card research">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <h2 style={{ fontSize: 24 }}>Research</h2>
        {!started && <button className="primary" onClick={run} disabled={busy}>{busy ? "Researching… (1–2 min)" : research ? "Re-run research" : "Run research"}</button>}
      </div>
      {err && <p className="note" role="alert">{err}</p>}
      {!research && !busy && <p className="mute">Searches current news for injuries, suspensions, rotation, motivation and form, then adjusts each side&apos;s expected goals. Costs roughly $0.15–0.40 per run.</p>}
      {research && <>
        <p className="small mute">Run {new Date(research.created_at).toLocaleString("en-GB")} · evidence confidence <b>{research.confidence}</b></p>
        <p>{research.summary}</p>
        <p><b>Lean:</b> {research.lean}</p>
        <table style={{ maxWidth: 520 }}>
          <thead><tr><th>Adjustment</th><th>{home}</th><th>{away}</th></tr></thead>
          <tbody>
            <tr><td>Attack</td><td className="num">{mult(research.home_attack)}</td><td className="num">{mult(research.away_attack)}</td></tr>
            <tr><td>Goals conceded</td><td className="num">{mult(research.home_defence)}</td><td className="num">{mult(research.away_defence)}</td></tr>
          </tbody>
        </table>
        {research.key_absences.length > 0 && <><h3 style={{ fontSize: 18, marginTop: 14 }}>Absences</h3>
          <ul>{research.key_absences.map((a, i) => <li key={i}><b>{team(a.team)}:</b> {a.player} — {a.status} <span className="badge dim">{a.impact} impact</span></li>)}</ul></>}
        {research.factors.length > 0 && <><h3 style={{ fontSize: 18, marginTop: 14 }}>Factors</h3>
          <ul>{research.factors.map((f, i) => <li key={i}><b>{f.factor}</b> ({team(f.favours)}): {f.detail}</li>)}</ul></>}
        {research.dossier && <details style={{ marginTop: 10 }}><summary>Full dossier</summary><div style={{ whiteSpace: "pre-wrap", fontSize: 14, marginTop: 8 }}>{research.dossier}</div></details>}
        {research.sources.length > 0 && <details style={{ marginTop: 10 }}><summary>Sources ({research.sources.length})</summary>
          <ul>{research.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul></details>}
      </>}
    </section>
  );
}
