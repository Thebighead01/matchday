// Market definitions shared by the model, odds sync, slip builder and settlement.
// Labels follow SportyBet's naming so a slip can be re-entered there without translation.

export type MarketKey = "1X2" | "DC" | "OU15" | "OU25" | "OU35" | "GG";

export interface Selection {
  market: MarketKey;
  sel: string;
  label: string; // SportyBet-style
}

export const MARKETS: Record<MarketKey, { name: string; sels: { sel: string; label: string }[] }> = {
  "1X2": { name: "1X2", sels: [{ sel: "1", label: "Home" }, { sel: "X", label: "Draw" }, { sel: "2", label: "Away" }] },
  DC: { name: "Double Chance", sels: [{ sel: "1X", label: "Home or Draw" }, { sel: "X2", label: "Draw or Away" }, { sel: "12", label: "Home or Away" }] },
  OU15: { name: "Over/Under 1.5", sels: [{ sel: "O", label: "Over 1.5" }, { sel: "U", label: "Under 1.5" }] },
  OU25: { name: "Over/Under 2.5", sels: [{ sel: "O", label: "Over 2.5" }, { sel: "U", label: "Under 2.5" }] },
  OU35: { name: "Over/Under 3.5", sels: [{ sel: "O", label: "Over 3.5" }, { sel: "U", label: "Under 3.5" }] },
  GG: { name: "GG/NG", sels: [{ sel: "Y", label: "GG (both score)" }, { sel: "N", label: "NG" }] },
};

export const MARKET_KEYS = Object.keys(MARKETS) as MarketKey[];

export function selectionLabel(market: string, sel: string): string {
  const m = MARKETS[market as MarketKey];
  const s = m?.sels.find((x) => x.sel === sel);
  return m && s ? `${m.name} · ${s.label}` : `${market} · ${sel}`;
}

/** Did this selection win, given the full-time score? Regular time only, as bookmakers settle. */
export function settle(market: string, sel: string, hg: number, ag: number): "won" | "lost" {
  const t = hg + ag;
  let won = false;
  switch (market) {
    case "1X2": won = sel === "1" ? hg > ag : sel === "X" ? hg === ag : ag > hg; break;
    case "DC": won = sel === "1X" ? hg >= ag : sel === "X2" ? ag >= hg : hg !== ag; break;
    case "OU15": won = sel === "O" ? t > 1.5 : t < 1.5; break;
    case "OU25": won = sel === "O" ? t > 2.5 : t < 2.5; break;
    case "OU35": won = sel === "O" ? t > 3.5 : t < 3.5; break;
    case "GG": won = sel === "Y" ? hg > 0 && ag > 0 : !(hg > 0 && ag > 0); break;
  }
  return won ? "won" : "lost";
}

/**
 * Map an API-Football odds bet (name + value) to our market/selection.
 * Returns null for markets we don't model.
 */
export function mapApiOdd(betName: string, value: string): { market: MarketKey; sel: string } | null {
  const n = betName.toLowerCase().trim();
  const v = String(value).toLowerCase().trim();
  if (n === "match winner") {
    if (v === "home") return { market: "1X2", sel: "1" };
    if (v === "draw") return { market: "1X2", sel: "X" };
    if (v === "away") return { market: "1X2", sel: "2" };
  }
  if (n === "double chance") {
    if (v === "home/draw") return { market: "DC", sel: "1X" };
    if (v === "draw/away") return { market: "DC", sel: "X2" };
    if (v === "home/away") return { market: "DC", sel: "12" };
  }
  if (n === "goals over/under") {
    const m = v.match(/^(over|under) (1\.5|2\.5|3\.5)$/);
    if (m) {
      const key = ({ "1.5": "OU15", "2.5": "OU25", "3.5": "OU35" } as const)[m[2] as "1.5" | "2.5" | "3.5"];
      return { market: key, sel: m[1] === "over" ? "O" : "U" };
    }
  }
  if (n === "both teams score") {
    if (v === "yes") return { market: "GG", sel: "Y" };
    if (v === "no") return { market: "GG", sel: "N" };
  }
  return null;
}
