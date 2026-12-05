import { test } from "node:test";
import assert from "node:assert/strict";
import { matchTeams, similarity } from "../lib/teammatch.ts";
import { csvToResults, seasonCode, indexResults } from "../lib/footballdata.ts";

test("season code", () => {
  assert.equal(seasonCode(2026), "2627");
  assert.equal(seasonCode(2099), "9900");
});

test("csv parsing, skips unplayed rows and BOM", () => {
  const csv = "﻿Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR\r\nE0,22/08/2026,15:00,Man United,Nott'm Forest,2,1,H\r\nE0,23/08/26,16:30,\"Brighton\",Wolves,0,0,D\r\nE0,30/08/2026,15:00,Spurs,Arsenal,,,\r\n";
  const r = csvToResults(csv);
  assert.equal(r.length, 2);
  assert.equal(r[0].home, "Man United");
  assert.equal(r[1].date.getUTCFullYear(), 2026);
  const { results, names } = indexResults(r);
  assert.equal(names.length, 4);
  assert.equal(results[0].hg, 2);
});

test("team matching across sources", () => {
  const api = [
    { id: 33, name: "Manchester United" }, { id: 50, name: "Manchester City" }, { id: 65, name: "Nottingham Forest" },
    { id: 51, name: "Brighton" }, { id: 39, name: "Wolves" }, { id: 47, name: "Tottenham" }, { id: 66, name: "Aston Villa" },
    { id: 530, name: "Atletico Madrid" }, { id: 531, name: "Athletic Club" }, { id: 163, name: "Borussia Mönchengladbach" },
    { id: 165, name: "Borussia Dortmund" }, { id: 192, name: "1. FC Köln" }, { id: 85, name: "Paris Saint Germain" },
  ];
  const fd = ["Man United", "Man City", "Nott'm Forest", "Brighton", "Wolves", "Tottenham", "Aston Villa", "Ath Madrid", "Ath Bilbao", "M'gladbach", "Dortmund", "FC Koln", "Paris SG"];
  const m = matchTeams(api, fd);
  const expect: Record<number, string> = { 33: "Man United", 50: "Man City", 65: "Nott'm Forest", 51: "Brighton", 39: "Wolves", 47: "Tottenham", 66: "Aston Villa", 530: "Ath Madrid", 531: "Ath Bilbao", 163: "M'gladbach", 165: "Dortmund", 192: "FC Koln", 85: "Paris SG" };
  for (const [id, name] of Object.entries(expect)) assert.equal(m.get(Number(id)), name, `id ${id}`);
  assert.ok(similarity("Manchester United", "Man City") < 0.6);
});
