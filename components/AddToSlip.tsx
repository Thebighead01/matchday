"use client";
import { useSlip } from "./slip.tsx";

interface Props { fixtureId: number; match: string; league: string; kickoff: string; market: string; sel: string; label: string; sporty: string; p: number; price: number | null; className?: string }

export function AddToSlip(o: Props) {
  const { add, legs } = useSlip();
  const inSlip = legs.some((l) => l.fixture_id === o.fixtureId && l.market === o.market && l.selection === o.sel);
  return (
    <button className={o.className} style={{ minHeight: 36 }} aria-label={`Add ${o.label} to slip`}
      onClick={() => add({ fixture_id: o.fixtureId, market: o.market, selection: o.sel, label: `${o.label} (${o.sporty})`, match: o.match, league: o.league, kickoff: o.kickoff, model_prob: o.p, price: o.price })}>
      {inSlip ? "In slip ✓" : "Add"}
    </button>
  );
}
