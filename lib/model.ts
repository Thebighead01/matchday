// The prediction engine. Pure functions only (no DB, no network) so it can be unit-tested.
//
// 1. fitLeague(): time-weighted Dixon-Coles style team ratings via iterative fitting.
//    Each team gets an attack and defence multiplier; the league gets a baseline (mu) and home advantage.
//    Old matches count less (exponential decay), and every team is pulled toward average by a prior,
//    so a hot or cold 5-game run doesn't swing ratings wildly.
// 2. scoreMatrix(): probability of every scoreline from the two expected-goal figures.
// 3. marketProbs(): every market we price, derived from the matrix.
// 4. blendWithMarket(): combine model probabilities with bookmaker odds (margin removed).

import { MARKETS, type MarketKey } from "./markets.ts";

export interface Result {
  home: number;
  away: number;
  hg: number;
  ag: number;
  date: string | Date;
}

export interface TeamRating {
  attack: number;
  defence: number; // >1 = concedes more than average
  games: number; // effective weighted games
}

export interface LeagueFit {
  mu: number; // baseline goals for an average away side vs average home side
  homeAdv: number;
  rho: number;
  teams: Map<number, TeamRating>;
  matches: number;
}

export interface FitOptions {
  xi?: number; // decay per day. 0.0065 ≈ 107-day half-life (Dixon & Coles 1997)
  prior?: number; // pseudo-goals pulling each rating to 1.0
  rho?: number; // low-score correlation adjustment
  iterations?: number;
  now?: Date;
  /** Optional per-team prior means (default 1/1). Promoted teams start below average. */
  priors?: Map<number, { attack: number; defence: number }>;
}

export function fitLeague(results: Result[], opts: FitOptions = {}): LeagueFit {
  const xi = opts.xi ?? 0.0065;
  const K = opts.prior ?? 4;
  const rho = opts.rho ?? -0.1;
  const now = (opts.now ?? new Date()).getTime();
  const day = 86_400_000;

  const games = results
    .filter((r) => Number.isFinite(r.hg) && Number.isFinite(r.ag))
    .map((r) => {
      const age = Math.max(0, (now - new Date(r.date).getTime()) / day);
      return { ...r, w: Math.exp(-xi * age) };
    });

  const ids = new Set<number>();
  for (const g of games) { ids.add(g.home); ids.add(g.away); }
  const att = new Map<number, number>();
  const def = new Map<number, number>();
  const wsum = new Map<number, number>();
  for (const id of ids) { att.set(id, 1); def.set(id, 1); wsum.set(id, 0); }
  for (const g of games) {
    wsum.set(g.home, wsum.get(g.home)! + g.w);
    wsum.set(g.away, wsum.get(g.away)! + g.w);
  }

  const W = games.reduce((s, g) => s + g.w, 0) || 1;
  let mu = games.reduce((s, g) => s + g.w * g.ag, 0) / W || 1.2;
  let hfa = (games.reduce((s, g) => s + g.w * g.hg, 0) / W || 1.5) / mu;

  for (let it = 0; it < (opts.iterations ?? 60); it++) {
    const aNum = new Map<number, number>(), aDen = new Map<number, number>();
    const dNum = new Map<number, number>(), dDen = new Map<number, number>();
    for (const id of ids) {
      const pr = opts.priors?.get(id);
      aNum.set(id, K * (pr?.attack ?? 1)); aDen.set(id, K);
      dNum.set(id, K * (pr?.defence ?? 1)); dDen.set(id, K);
    }
    for (const g of games) {
      // home attacking, away defending
      aNum.set(g.home, aNum.get(g.home)! + g.w * g.hg);
      aDen.set(g.home, aDen.get(g.home)! + g.w * mu * hfa * def.get(g.away)!);
      aNum.set(g.away, aNum.get(g.away)! + g.w * g.ag);
      aDen.set(g.away, aDen.get(g.away)! + g.w * mu * def.get(g.home)!);
      dNum.set(g.home, dNum.get(g.home)! + g.w * g.ag);
      dDen.set(g.home, dDen.get(g.home)! + g.w * mu * att.get(g.away)!);
      dNum.set(g.away, dNum.get(g.away)! + g.w * g.hg);
      dDen.set(g.away, dDen.get(g.away)! + g.w * mu * hfa * att.get(g.home)!);
    }
    for (const id of ids) {
      att.set(id, aNum.get(id)! / aDen.get(id)!);
      def.set(id, dNum.get(id)! / dDen.get(id)!);
    }
    // normalise so the average team is 1.0 / 1.0, absorbing the scale into mu
    const n = ids.size || 1;
    const ma = [...att.values()].reduce((s, x) => s + x, 0) / n;
    const md = [...def.values()].reduce((s, x) => s + x, 0) / n;
    for (const id of ids) { att.set(id, att.get(id)! / ma); def.set(id, def.get(id)! / md); }

    let hn = 0, hd = 0, an = 0, ad = 0;
    for (const g of games) {
      hn += g.w * g.hg; hd += g.w * mu * att.get(g.home)! * def.get(g.away)!;
      an += g.w * g.ag; ad += g.w * att.get(g.away)! * def.get(g.home)!;
    }
    if (hd > 0) hfa = hn / hd;
    if (ad > 0) mu = an / ad;
  }

  const teams = new Map<number, TeamRating>();
  for (const id of ids) teams.set(id, { attack: att.get(id)!, defence: def.get(id)!, games: wsum.get(id)! });
  return { mu, homeAdv: hfa, rho, teams, matches: games.length };
}

export function expectedGoals(
  fit: Pick<LeagueFit, "mu" | "homeAdv">,
  home: TeamRating | undefined,
  away: TeamRating | undefined,
): { lh: number; la: number } {
  const h = home ?? { attack: 1, defence: 1, games: 0 };
  const a = away ?? { attack: 1, defence: 1, games: 0 };
  return { lh: fit.mu * fit.homeAdv * h.attack * a.defence, la: fit.mu * h.defence * a.attack };
}

function pois(k: number, l: number): number {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}

export function scoreMatrix(lh: number, la: number, rho = -0.1, max = 10): number[][] {
  const g: number[][] = [];
  let tot = 0;
  for (let i = 0; i <= max; i++) {
    g[i] = [];
    for (let j = 0; j <= max; j++) {
      let p = pois(i, lh) * pois(j, la);
      if (i === 0 && j === 0) p *= 1 - lh * la * rho;
      else if (i === 0 && j === 1) p *= 1 + lh * rho;
      else if (i === 1 && j === 0) p *= 1 + la * rho;
      else if (i === 1 && j === 1) p *= 1 - rho;
      p = Math.max(0, p);
      g[i][j] = p;
      tot += p;
    }
  }
  for (const row of g) for (let j = 0; j < row.length; j++) row[j] /= tot;
  return g;
}

export type Probs = Record<MarketKey, Record<string, number>>;

/**
 * Every market we price. Half markets split total expected goals by the league's first-half share
 * (about 44% of goals come before half-time in most leagues) and treat halves as independent Poisson.
 */
export function marketProbs(g: number[][], h1Share = 0.45): Probs {
  let H = 0, D = 0, A = 0, O05 = 0, O15 = 0, O25 = 0, O35 = 0, GG = 0, mean = 0;
  for (let i = 0; i < g.length; i++) for (let j = 0; j < g[i].length; j++) {
    const p = g[i][j];
    if (i > j) H += p; else if (i === j) D += p; else A += p;
    const t = i + j;
    mean += t * p;
    if (t > 0) O05 += p;
    if (t > 1) O15 += p;
    if (t > 2) O25 += p;
    if (t > 3) O35 += p;
    if (i > 0 && j > 0) GG += p;
  }
  const l1 = mean * h1Share, l2 = mean * (1 - h1Share);
  let first = 0, second = 0, equal = 0;
  for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) {
    const p = pois(a, l1) * pois(b, l2);
    if (a > b) first += p; else if (b > a) second += p; else equal += p;
  }
  const hs = first + second + equal;
  return {
    "1X2": { "1": H, X: D, "2": A },
    DC: { "1X": H + D, X2: D + A, "12": H + A },
    OU05: { O: O05, U: 1 - O05 },
    OU15: { O: O15, U: 1 - O15 },
    OU25: { O: O25, U: 1 - O25 },
    OU35: { O: O35, U: 1 - O35 },
    GG: { Y: GG, N: 1 - GG },
    H1G: { O: 1 - Math.exp(-l1), U: Math.exp(-l1) },
    HSH: { "1": first / hs, "2": second / hs, E: equal / hs },
  };
}

/** Most likely scoreline within the most likely result, so the score agrees with the 1X2 lean. */
export function predictedScore(g: number[][]): { h: number; a: number; p: number } {
  let H = 0, D = 0, A = 0;
  for (let i = 0; i < g.length; i++) for (let j = 0; j < g[i].length; j++) { if (i > j) H += g[i][j]; else if (i === j) D += g[i][j]; else A += g[i][j]; }
  const want = H >= D && H >= A ? "H" : A >= D ? "A" : "D";
  let best = { h: 1, a: 1, p: 0 };
  for (let i = 0; i < g.length; i++) for (let j = 0; j < g[i].length; j++) {
    const r = i > j ? "H" : i === j ? "D" : "A";
    if (r === want && g[i][j] > best.p) best = { h: i, a: j, p: g[i][j] };
  }
  return best;
}

/** Remove the bookmaker margin from a set of prices covering one market (proportional method). */
export function devig(prices: Record<string, number>): Record<string, number> | null {
  const entries = Object.entries(prices).filter(([, p]) => p > 1);
  if (entries.length < 2) return null;
  const inv = entries.map(([k, p]) => [k, 1 / p] as const);
  const s = inv.reduce((a, [, x]) => a + x, 0);
  return Object.fromEntries(inv.map(([k, x]) => [k, x / s]));
}

/**
 * Blend model and market. w = weight on market (0..1). Only applied to complete markets
 * (all outcomes priced) — double chance is rebuilt from the blended 1X2 so they stay consistent.
 */
export function blendWithMarket(model: Probs, odds: Partial<Record<MarketKey, Record<string, number>>>, w: number): Probs {
  const out = JSON.parse(JSON.stringify(model)) as Probs;
  if (w <= 0) return out;
  for (const key of (Object.keys(MARKETS) as MarketKey[]).filter((k) => k !== "DC")) {
    const o = odds[key];
    const need = MARKETS[key].sels.map((s) => s.sel);
    if (!o || !need.every((s) => o[s] > 1)) continue;
    const fair = devig(Object.fromEntries(need.map((s) => [s, o[s]])));
    if (!fair) continue;
    for (const s of need) out[key][s] = (1 - w) * model[key][s] + w * fair[s];
  }
  const m = out["1X2"];
  out.DC = { "1X": m["1"] + m.X, X2: m.X + m["2"], "12": m["1"] + m["2"] };
  return out;
}

/** Quarter-Kelly stake as a fraction of bankroll; 0 when there is no edge. */
export function kellyStake(p: number, price: number, fraction = 0.25): number {
  if (!(price > 1)) return 0;
  const f = (p * price - 1) / (price - 1);
  return f > 0 ? f * fraction : 0;
}

export function edge(p: number, price: number): number {
  return p * price - 1;
}

/** How much to trust a rating, from 0 to 1, based on weighted games behind both teams. */
export function confidence(home?: TeamRating, away?: TeamRating): number {
  const g = Math.min(home?.games ?? 0, away?.games ?? 0);
  return Math.max(0, Math.min(1, g / 15));
}
