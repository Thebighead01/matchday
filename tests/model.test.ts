import { test } from "node:test";
import assert from "node:assert/strict";
import { fitLeague, expectedGoals, scoreMatrix, marketProbs, devig, blendWithMarket, kellyStake, type Result } from "../lib/model.ts";
import { settle, mapApiOdd } from "../lib/markets.ts";

// Simulate a league with known strengths and check the fit recovers them.
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32); }
function poisSample(l: number, r: () => number) { let k = 0, p = Math.exp(-l), s = p; const u = r(); while (u > s) { k++; p *= l / k; s += p; } return k; }

test("fit recovers true team strengths", () => {
  const r = rng(7);
  const trueAtt = [1.6, 1.3, 1.1, 1.0, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
  const trueDef = [0.6, 0.8, 0.9, 1.0, 1.0, 1.05, 1.1, 1.2, 1.3, 1.4];
  const mu = 1.2, hfa = 1.25;
  const res: Result[] = [];
  const now = new Date("2026-12-05");
  for (let season = 0; season < 4; season++)
    for (let h = 0; h < 10; h++) for (let a = 0; a < 10; a++) {
      if (h === a) continue;
      res.push({ home: h, away: a, hg: poisSample(mu * hfa * trueAtt[h] * trueDef[a], r), ag: poisSample(mu * trueAtt[a] * trueDef[h], r), date: new Date(now.getTime() - (season * 90 + 5) * 864e5) });
    }
  const fit = fitLeague(res, { now, prior: 1, xi: 0.001 });
  assert.ok(Math.abs(fit.homeAdv - hfa) < 0.15, `homeAdv ${fit.homeAdv}`);
  const best = fit.teams.get(0)!, worst = fit.teams.get(9)!;
  assert.ok(best.attack > 1.3 && worst.attack < 0.9, `att ${best.attack} ${worst.attack}`);
  assert.ok(best.defence < 0.8 && worst.defence > 1.15, `def ${best.defence} ${worst.defence}`);
  const { lh, la } = expectedGoals(fit, fit.teams.get(0), fit.teams.get(9));
  assert.ok(lh > 2.5 && la < 0.6, `xg ${lh} ${la}`);
});

test("score matrix sums to 1 and markets are consistent", () => {
  const p = marketProbs(scoreMatrix(1.6, 1.1));
  const s = p["1X2"]["1"] + p["1X2"].X + p["1X2"]["2"];
  assert.ok(Math.abs(s - 1) < 1e-9);
  assert.ok(p["1X2"]["1"] > p["1X2"]["2"]);
  assert.ok(Math.abs(p.OU25.O + p.OU25.U - 1) < 1e-9);
  assert.ok(p.OU15.O > p.OU25.O && p.OU25.O > p.OU35.O);
  assert.ok(Math.abs(p.DC["1X"] - (p["1X2"]["1"] + p["1X2"].X)) < 1e-12);
});

test("devig removes margin", () => {
  const f = devig({ "1": 2.0, X: 3.4, "2": 3.8 })!;
  assert.ok(Math.abs(f["1"] + f.X + f["2"] - 1) < 1e-9);
  assert.ok(f["1"] < 0.5);
});

test("blend moves toward market and keeps DC consistent", () => {
  const model = marketProbs(scoreMatrix(2.0, 1.0));
  const b = blendWithMarket(model, { "1X2": { "1": 3.0, X: 3.3, "2": 2.4 } }, 0.5);
  assert.ok(b["1X2"]["1"] < model["1X2"]["1"]);
  assert.ok(Math.abs(b.DC["1X"] - (b["1X2"]["1"] + b["1X2"].X)) < 1e-12);
  assert.equal(b.OU25.O, model.OU25.O);
});

test("kelly is zero without edge", () => {
  assert.equal(kellyStake(0.4, 2.0), 0);
  assert.ok(kellyStake(0.6, 2.0) > 0);
});

test("settlement", () => {
  assert.equal(settle("1X2", "1", 2, 1), "won");
  assert.equal(settle("DC", "X2", 1, 1), "won");
  assert.equal(settle("OU25", "O", 2, 1), "won");
  assert.equal(settle("OU25", "U", 2, 1), "lost");
  assert.equal(settle("GG", "Y", 1, 0), "lost");
});

test("api odds mapping", () => {
  assert.deepEqual(mapApiOdd("Match Winner", "Home"), { market: "1X2", sel: "1" });
  assert.deepEqual(mapApiOdd("Goals Over/Under", "Over 2.5"), { market: "OU25", sel: "O" });
  assert.deepEqual(mapApiOdd("Double Chance", "Draw/Away"), { market: "DC", sel: "X2" });
  assert.equal(mapApiOdd("Goals Over/Under", "Over 4.5"), null);
});

test("promoted-team prior pulls an unknown side below average", () => {
  const now = new Date("2026-12-05");
  const res: Result[] = [];
  for (let k = 0; k < 6; k++) for (let h = 0; h < 6; h++) for (let a = 0; a < 6; a++) if (h !== a) res.push({ home: h, away: a, hg: 1, ag: 1, date: new Date(now.getTime() - (k * 30 + h + a) * 864e5) });
  res.push({ home: 6, away: 0, hg: 1, ag: 1, date: now }, { home: 1, away: 6, hg: 1, ag: 1, date: now });
  const plain = fitLeague(res, { now }).teams.get(6)!;
  const pr = fitLeague(res, { now, priors: new Map([[6, { attack: 0.78, defence: 1.25 }]]) }).teams.get(6)!;
  assert.ok(pr.attack < plain.attack && pr.defence > plain.defence, `${pr.attack} ${plain.attack}`);
});
