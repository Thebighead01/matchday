import { test } from "node:test";
import assert from "node:assert/strict";
import { marketProbs, scoreMatrix, predictedScore } from "../lib/model.ts";
import { settle, mapApiOdd } from "../lib/markets.ts";
import { buildOptions, mainCall, moreOptions, tier } from "../lib/calls.ts";
import { buildAnalysis } from "../lib/analysis.ts";
import type { MarketKey } from "../lib/markets.ts";

test("half markets are valid distributions and react to goals", () => {
  const lo = marketProbs(scoreMatrix(0.9, 0.7), 0.44), hi = marketProbs(scoreMatrix(2.2, 1.6), 0.44);
  for (const p of [lo, hi]) {
    assert.ok(Math.abs(p.HSH["1"] + p.HSH["2"] + p.HSH.E - 1) < 1e-9);
    assert.ok(Math.abs(p.H1G.O + p.H1G.U - 1) < 1e-9);
    assert.ok(p.OU05.O > p.OU15.O);
    assert.ok(p.HSH["2"] > p.HSH["1"], "second half should carry more goals at 44% first-half share");
  }
  assert.ok(hi.H1G.O > lo.H1G.O && hi.HSH.E < lo.HSH.E);
});

test("predicted score agrees with the 1X2 lean", () => {
  const s = predictedScore(scoreMatrix(0.9, 1.9));
  assert.ok(s.a > s.h, `${s.h}-${s.a}`);
  const d = predictedScore(scoreMatrix(1.0, 1.0));
  assert.ok(d.h >= 0 && d.a >= 0);
});

test("settlement with half-time scores", () => {
  assert.equal(settle("HSH", "2", 2, 1, 0, 0), "won");
  assert.equal(settle("HSH", "E", 2, 0, 1, 0), "won");
  assert.equal(settle("H1G", "O", 1, 0, 0, 0), "lost");
  assert.equal(settle("HSH", "1", 1, 0, null, null), null);
  assert.equal(settle("OU05", "O", 0, 0), "lost");
  assert.deepEqual(mapApiOdd("Highest Scoring Half", "2nd Half"), { market: "HSH", sel: "2" });
  assert.deepEqual(mapApiOdd("Goals Over/Under", "Over 0.5"), { market: "OU05", sel: "O" });
});

test("calls: tiers, main call skips useless short prices, value flag", () => {
  assert.equal(tier(0.8), "Banker");
  assert.equal(tier(0.65), "Strong");
  assert.equal(tier(0.55), "Lean");
  const p = marketProbs(scoreMatrix(2.0, 0.8), 0.44);
  const lines = (Object.keys(p) as MarketKey[]).flatMap((m) => Object.entries(p[m]).map(([sel, v]) => ({ market: m, sel, final: v, price: m === "GG" && sel === "Y" ? 2.1 : null, edge: m === "GG" && sel === "Y" ? v * 2.1 - 1 : null })));
  const opts = buildOptions(lines, "Arsenal", "Fulham");
  const main = mainCall(opts)!;
  assert.ok(main.p <= 0.86 && main.p >= 0.55, `${main.label} ${main.p}`);
  assert.ok(!opts.some((o) => o.label === "Under 0.5 goals"));
  assert.ok(opts.find((o) => o.label === "Arsenal to win")!.p > 0.5);
  const more = moreOptions(opts, main);
  assert.ok(more.length > 2 && more.length <= 8 && !more.includes(main));
  assert.ok(opts.every((o) => Math.abs(o.minOdds - Math.ceil(100 / o.p) / 100) < 1e-9));
});

test("analysis bullets come from history", () => {
  const mk = (d: string, h: string, a: string, hg: number, ag: number) => ({ d, h, a, hg, ag, hh: Math.min(hg, 1), ha: 0 });
  const hist = (t: string) => Array.from({ length: 12 }, (_, i) => mk(`2026-11-${String(28 - i * 2).padStart(2, "0")}`, i % 2 ? t : "X", i % 2 ? "X" : t, 2, 1));
  const a = buildAnalysis({ name: "Chelsea", fd: "Chelsea", hist: hist("Chelsea") }, { name: "Liverpool", fd: "Liverpool", hist: hist("Liverpool") }, "2026-07-01",
    [{ side: "home", player: "Cole Palmer", type: "Missing Fixture", reason: "Injury" }]);
  assert.equal(a.form.home.length, 5);
  assert.ok(a.bullets.some((b) => b.startsWith("Form (last 5)")));
  assert.ok(a.bullets.some((b) => b.includes("Both teams scored")));
  assert.ok(a.bullets.some((b) => b.includes("Out for Chelsea: Cole Palmer")));
  assert.ok(a.bullets.some((b) => b.includes("at home this season")));
});
