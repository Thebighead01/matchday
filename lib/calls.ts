// Turns priced markets into tipster-style calls: plain-English options, confidence tiers,
// the minimum odds worth taking, and one main call per match. Pure functions.
import type { MarketKey } from "./markets.ts";
import { MARKETS } from "./markets.ts";

export type Tier = "Banker" | "Strong" | "Lean" | "Long shot";

export interface CallOption {
  market: MarketKey; sel: string;
  label: string;        // plain English: "Chelsea or draw"
  sporty: string;       // SportyBet market name: "Double Chance · Home or Draw"
  p: number; tier: Tier;
  minOdds: number;      // fair odds: below this price the call loses money over time
  price: number | null; // bookmaker / your SportyBet price if known
  value: boolean;       // price beats the model by a believable margin
}

export interface LineLike { market: MarketKey; sel: string; final: number; price: number | null; edge: number | null }

export function tier(p: number): Tier {
  return p >= 0.75 ? "Banker" : p >= 0.62 ? "Strong" : p >= 0.5 ? "Lean" : "Long shot";
}

export function friendly(market: MarketKey, sel: string, home: string, away: string): string | null {
  switch (market) {
    case "1X2": return sel === "1" ? `${home} to win` : sel === "2" ? `${away} to win` : "Draw";
    case "DC": return sel === "1X" ? `${home} or draw` : sel === "X2" ? `${away} or draw` : "Either team to win (no draw)";
    case "OU05": return sel === "O" ? "Over 0.5 goals" : null;
    case "OU15": return sel === "O" ? "Over 1.5 goals" : "Under 1.5 goals";
    case "OU25": return sel === "O" ? "Over 2.5 goals" : "Under 2.5 goals";
    case "OU35": return sel === "O" ? "Over 3.5 goals" : "Under 3.5 goals";
    case "GG": return sel === "Y" ? "Both teams to score (GG)" : "Not both teams to score (NG)";
    case "H1G": return sel === "O" ? "Goal in the 1st half" : "No goal in the 1st half";
    case "HSH": return sel === "1" ? "1st half has more goals" : sel === "2" ? "2nd half has more goals" : "Both halves equal";
  }
  return null;
}

export function buildOptions(lines: LineLike[], home: string, away: string): CallOption[] {
  const out: CallOption[] = [];
  for (const l of lines) {
    const label = friendly(l.market, l.sel, home, away);
    if (!label) continue;
    const m = MARKETS[l.market], s = m.sels.find((x) => x.sel === l.sel)!;
    const value = l.edge != null && l.edge >= 0.03 && l.edge <= 0.1;
    out.push({
      market: l.market, sel: l.sel, label, sporty: `${m.name} · ${s.label}`,
      p: l.final, tier: tier(l.final), minOdds: Math.ceil(100 / l.final) / 100, price: l.price, value,
    });
  }
  return out.sort((a, b) => b.p - a.p);
}

/**
 * The headline call: the most likely option that still pays something (fair odds ≥ ~1.16).
 * "Over 0.5 goals at 93%" is true but useless as a call, so very short prices are skipped.
 */
export function mainCall(options: CallOption[]): CallOption | null {
  const useful = options.filter((o) => o.p >= 0.55 && o.p <= 0.86);
  return useful[0] ?? options[0] ?? null;
}

/** Options worth showing under the main call: likely ones plus believable value picks, max 8. */
export function moreOptions(options: CallOption[], main: CallOption | null): CallOption[] {
  return options.filter((o) => o !== main && (o.p >= 0.5 || o.value)).slice(0, 8);
}
