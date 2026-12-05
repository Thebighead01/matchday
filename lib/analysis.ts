// Short written analysis for a match, built from stored match history and the injury feed.
// Pure functions: every sentence is computed from data, nothing is invented.
import type { HistMatch } from "./footballdata.ts";

export interface Side { name: string; fd: string | null; hist: HistMatch[] }
export interface Injury { side: "home" | "away"; player: string; type: string; reason: string }
export interface Analysis { form: { home: string[]; away: string[] }; bullets: string[] }

function view(m: HistMatch, team: string) {
  const home = m.h === team;
  const gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg;
  const r = gf > ga ? "W" : gf === ga ? "D" : "L";
  const h1 = m.hh != null && m.ha != null ? m.hh + m.ha : null;
  return { home, gf, ga, r, total: m.hg + m.ag, h1, opp: home ? m.a : m.h, d: m.d };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const f1 = (x: number) => x.toFixed(1);

export function buildAnalysis(home: Side, away: Side, seasonStart: string, injuries: Injury[]): Analysis {
  const bullets: string[] = [];
  const H = home.fd ? home.hist.map((m) => view(m, home.fd!)) : [];
  const A = away.fd ? away.hist.map((m) => view(m, away.fd!)) : [];
  const form = { home: H.slice(0, 5).map((v) => v.r), away: A.slice(0, 5).map((v) => v.r) };

  // Form in words
  const wins = (xs: typeof H) => xs.slice(0, 5).filter((v) => v.r === "W").length;
  const losses = (xs: typeof H) => xs.slice(0, 5).filter((v) => v.r === "L").length;
  if (H.length >= 5 && A.length >= 5) {
    bullets.push(`Form (last 5): ${home.name} won ${wins(H)}, lost ${losses(H)} · ${away.name} won ${wins(A)}, lost ${losses(A)}.`);
  }

  // Venue splits this season
  const hHome = H.filter((v) => v.home && v.d >= seasonStart);
  const aAway = A.filter((v) => !v.home && v.d >= seasonStart);
  if (hHome.length >= 3) bullets.push(`${home.name} at home this season: score ${f1(avg(hHome.map((v) => v.gf)))}, concede ${f1(avg(hHome.map((v) => v.ga)))} per game (${hHome.length} games).`);
  if (aAway.length >= 3) bullets.push(`${away.name} away this season: score ${f1(avg(aAway.map((v) => v.gf)))}, concede ${f1(avg(aAway.map((v) => v.ga)))} per game (${aAway.length} games).`);

  // Goal patterns over the last 10
  const h10 = H.slice(0, 10), a10 = A.slice(0, 10);
  if (h10.length >= 8 && a10.length >= 8) {
    const gg = (xs: typeof H) => xs.filter((v) => v.gf > 0 && v.ga > 0).length;
    const o25 = (xs: typeof H) => xs.filter((v) => v.total > 2).length;
    const o15 = (xs: typeof H) => xs.filter((v) => v.total > 1).length;
    bullets.push(`Both teams scored in ${gg(h10)}/${h10.length} of ${home.name}'s last games and ${gg(a10)}/${a10.length} of ${away.name}'s.`);
    bullets.push(`Over 2.5 goals: ${o25(h10)}/${h10.length} and ${o25(a10)}/${a10.length} · Over 1.5: ${o15(h10)}/${h10.length} and ${o15(a10)}/${a10.length}.`);
    const fts = (xs: typeof H) => xs.filter((v) => v.gf === 0).length;
    const cs = (xs: typeof H) => xs.filter((v) => v.ga === 0).length;
    if (fts(a10) >= 4) bullets.push(`${away.name} failed to score in ${fts(a10)} of their last ${a10.length}.`);
    if (fts(h10) >= 4) bullets.push(`${home.name} failed to score in ${fts(h10)} of their last ${h10.length}.`);
    if (cs(h10) >= 4) bullets.push(`${home.name} kept ${cs(h10)} clean sheets in their last ${h10.length}.`);
    if (cs(a10) >= 4) bullets.push(`${away.name} kept ${cs(a10)} clean sheets in their last ${a10.length}.`);
    // halves
    const withHt = [...h10, ...a10].filter((v) => v.h1 != null);
    const goals = withHt.reduce((s, v) => s + v.total, 0), first = withHt.reduce((s, v) => s + (v.h1 ?? 0), 0);
    if (withHt.length >= 10 && goals >= 15) {
      const second = Math.round(((goals - first) / goals) * 100);
      bullets.push(`${second}% of goals in these teams' recent games came after half-time.`);
    }
  }

  // Head to head
  if (home.fd && away.fd) {
    const h2h = home.hist.filter((m) => (m.h === home.fd && m.a === away.fd) || (m.h === away.fd && m.a === home.fd)).slice(0, 5);
    if (h2h.length) {
      const scores = h2h.map((m) => `${m.h === home.fd ? home.name : away.name} ${m.hg}-${m.ag}`).join(", ");
      const gg = h2h.filter((m) => m.hg > 0 && m.ag > 0).length;
      bullets.push(`Last ${h2h.length} meeting${h2h.length > 1 ? "s" : ""}: ${scores}${h2h.length >= 3 ? ` (both scored in ${gg})` : ""}.`);
    }
  }

  // Absences
  for (const side of ["home", "away"] as const) {
    const name = side === "home" ? home.name : away.name;
    const out = injuries.filter((i) => i.side === side && /missing/i.test(i.type)).map((i) => i.player);
    const doubt = injuries.filter((i) => i.side === side && !/missing/i.test(i.type)).map((i) => i.player);
    if (out.length) bullets.push(`Out for ${name}: ${out.slice(0, 5).join(", ")}${out.length > 5 ? ` +${out.length - 5} more` : ""}.`);
    if (doubt.length) bullets.push(`Doubtful for ${name}: ${doubt.slice(0, 4).join(", ")}.`);
  }

  return { form, bullets };
}
