"use client";
import { useRef, useState } from "react";
import type { MarketLine } from "@/lib/predict.ts";
import { useSlip } from "./slip.tsx";

interface Props { rated: boolean; lines: MarketLine[]; fixture: { id: number; match: string; league: string; kickoff: string } }

export function MarketsTable({ rated, lines, fixture }: Props) {
  const { add, legs } = useSlip();
  const [mine, setMine] = useState<Record<string, string>>(() => Object.fromEntries(lines.filter((l) => l.myPrice).map((l) => [`${l.market}|${l.sel}`, String(l.myPrice)])));
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  function change(l: MarketLine, v: string) {
    const k = `${l.market}|${l.sel}`;
    setMine((m) => ({ ...m, [k]: v }));
    clearTimeout(timers.current[k]);
    timers.current[k] = setTimeout(() => {
      fetch("/api/my-odds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fixture_id: fixture.id, market: l.market, selection: l.sel, price: Number(v) || null }) });
    }, 600);
  }

  const rows = lines.map((l) => {
    const my = Number(mine[`${l.market}|${l.sel}`]);
    const price = my > 1 ? my : l.bookPrice;
    const e = rated && price ? l.final * price - 1 : null;
    const kelly = price && e! > 0 ? (e! / (price - 1)) / 4 : 0;
    return { l, price, e, kelly };
  });
  const bestKey = rows.filter((r) => r.e != null && r.e > 0.02).sort((a, b) => b.e! - a.e!)[0];
  const inSlip = (l: MarketLine) => legs.some((x) => x.fixture_id === fixture.id && x.market === l.market && x.selection === l.sel);

  return (
    <div className="scroll">
      <table>
        <thead><tr><th>Market</th><th>Model</th><th>Final</th><th>Fair odds</th><th>Book</th><th>SportyBet</th><th>Edge</th><th>Stake*</th><th></th></tr></thead>
        <tbody>
          {rows.map(({ l, price, e, kelly }) => (
            <tr key={`${l.market}${l.sel}`} className={bestKey && bestKey.l === l ? "best" : ""}>
              <td>{l.label}</td>
              <td className="num mute">{(l.model * 100).toFixed(1)}%</td>
              <td className="num"><b>{(l.final * 100).toFixed(1)}%</b></td>
              <td className="num">{l.fair.toFixed(2)}</td>
              <td className="num mute">{l.bookPrice ? l.bookPrice.toFixed(2) : "–"}</td>
              <td><input aria-label={`SportyBet odds for ${l.label}`} type="number" step="0.01" min="1" inputMode="decimal" placeholder="–" value={mine[`${l.market}|${l.sel}`] ?? ""} onChange={(ev) => change(l, ev.target.value)} /></td>
              <td className={`num ${e != null && e > 0 ? "pos" : "mute"}`}>{e != null ? `${e > 0 ? "+" : ""}${(e * 100).toFixed(1)}%` : "–"}</td>
              <td className="num">{kelly > 0 ? `${(kelly * 100).toFixed(1)}%` : "–"}</td>
              <td><button style={{ minHeight: 34 }} onClick={() => add({ fixture_id: fixture.id, market: l.market, selection: l.sel, label: l.label, match: fixture.match, league: fixture.league, kickoff: fixture.kickoff, model_prob: l.final, price: price ?? null })}>{inSlip(l) ? "In slip" : "Add"}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rated && <p className="note">No model rating for one or both teams yet, so these numbers are the bookmaker&apos;s view and no edge is shown.</p>}
      {bestKey && bestKey.e! > 0.1 && <p className="note">An edge above 10% against a major bookmaker usually means the model is missing something (a promoted side, injuries, a new manager). Check the news before trusting it.</p>}
      <p className="small mute">Model = statistics (+ research if run). Final = model blended with the bookmaker&apos;s margin-free odds. Edge uses your SportyBet price if entered, otherwise the API bookmaker. *Quarter-Kelly share of bankroll.</p>
    </div>
  );
}
