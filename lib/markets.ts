// Market definitions shared by the model, odds sync, slip builder, calls and settlement.
// Labels follow SportyBet's naming so a slip can be re-entered there without translation.

export type MarketKey = "1X2" | "DC" | "OU05" | "OU15" | "OU25" | "OU35" | "GG" | "H1G" | "HSH";

export const MARKETS: Record<MarketKey, { name: string; sels: { sel: string; label: string }[] }> = {
  "1X2": { name: "1X2", sels: [{ sel: "1", label: "Home" }, { sel: "X", label: "Draw" }, { sel: "2", label: "Away" }] },
  DC: { name: "Double Chance", sels: [{ sel: "1X", label: "Home or Draw" }, { sel: "X2", label: "Draw or Away" }, { sel: "12", label: "Home or Away" }] },
  OU05: { name: "Over/Under 0.5", sels: [{ sel: "O", label: "Over 0.5" }, { sel: "U", label: "Under 0.5" }] },
  OU15: { name: "Over/Under 1.5", sels: [{ sel: "O", label: "Over 1.5" }, { sel: "U", label: "Under 1.5" }] },
  OU25: { name: "Over/Under 2.5", sels: [{ sel: "O", label: "Over 2.5" }, { sel: "U", label: "Under 2.5" }] },
  OU35: { name: "Over/Under 3.5", sels: [{ sel: "O", label: "Over 3.5" }, { sel: "U", label: "Under 3.5" }] },
  GG: { name: "GG/NG", sels: [{ sel: "Y", label: "GG" }, { sel: "N", label: "NG" }] },
  H1G: { name: "1st Half Over/Under 0.5", sels: [{ sel: "O", label: "Over 0.5" }, { sel: "U", label: "Under 0.5" }] },
  HSH: { name: "Highest Scoring Half", sels: [{ sel: "1", label: "1st Half" }, { sel: "2", label: "2nd Half" }, { sel: "E", label: "Equal" }] },
};

export const MARKET_KEYS = Object.keys(MARKETS) as MarketKey[];
const HALF_MARKETS = new Set(["H1G", "HSH"]);

export function selectionLabel(market: string, sel: string): string {
  const m = MARKETS[market as MarketKey];
  const s = m?.sels.find((x) => x.sel === sel);
  return m && s ? `${m.name} · ${s.label}` : `${market} · ${sel}`;
}

/**
 * Did this selection win? Regular time only, as bookmakers settle. Half markets need the half-time
 * score; returns null when it's missing so the bet stays open rather than being graded wrongly.
 */
export function settle(market: string, sel: string, hg: number, ag: number, hth?: number | null, hta?: number | null): "won" | "lost" | null {
  const t = hg + ag;
  let won = false;
  if (HALF_MARKETS.has(market) && (hth == null || hta == null)) return null;
  switch (market) {
    case "1X2": won = sel === "1" ? hg > ag : sel === "X" ? hg === ag : ag > hg; break;
    case "DC": won = sel === "1X" ? hg >= ag : sel === "X2" ? ag >= hg : hg !== ag; break;
    case "OU05": won = sel === "O" ? t > 0.5 : t < 0.5; break;
    case "OU15": won = sel === "O" ? t > 1.5 : t < 1.5; break;
    case "OU25": won = sel === "O" ? t > 2.5 : t < 2.5; break;
    case "OU35": won = sel === "O" ? t > 3.5 : t < 3.5; break;
    case "GG": won = sel === "Y" ? hg > 0 && ag > 0 : !(hg > 0 && ag > 0); break;
    case "H1G": { const h1 = hth! + hta!; won = sel === "O" ? h1 > 0 : h1 === 0; break; }
    case "HSH": {
      const h1 = hth! + hta!, h2 = t - h1;
      won = sel === "1" ? h1 > h2 : sel === "2" ? h2 > h1 : h1 === h2;
      break;
    }
    default: return null;
  }
  return won ? "won" : "lost";
}

/** Map an API-Football odds bet (name + value) to our market/selection, or null if we don't model it. */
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
    const m = v.match(/^(over|under) (0\.5|1\.5|2\.5|3\.5)$/);
    if (m) {
      const key = ({ "0.5": "OU05", "1.5": "OU15", "2.5": "OU25", "3.5": "OU35" } as const)[m[2] as "0.5"];
      return { market: key, sel: m[1] === "over" ? "O" : "U" };
    }
  }
  if (n === "goals over/under first half") {
    if (v === "over 0.5") return { market: "H1G", sel: "O" };
    if (v === "under 0.5") return { market: "H1G", sel: "U" };
  }
  if (n === "highest scoring half") {
    if (v.startsWith("1st")) return { market: "HSH", sel: "1" };
    if (v.startsWith("2nd")) return { market: "HSH", sel: "2" };
    if (v === "draw" || v === "equal" || v === "x") return { market: "HSH", sel: "E" };
  }
  if (n === "both teams score") {
    if (v === "yes") return { market: "GG", sel: "Y" };
    if (v === "no") return { market: "GG", sel: "N" };
  }
  return null;
}
