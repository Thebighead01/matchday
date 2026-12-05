// Free results history from football-data.co.uk (current and previous season CSVs).
// Used to fit the model because the free API-Football plan does not include the current season.
import type { Result } from "./model.ts";

// API-Football league id -> football-data.co.uk division code
export const FD_CODES: Record<number, string> = {
  39: "E0", 40: "E1", 41: "E2", 42: "E3",
  140: "SP1", 141: "SP2", 135: "I1", 136: "I2", 78: "D1", 79: "D2", 61: "F1", 62: "F2",
  88: "N1", 94: "P1", 203: "T1", 144: "B1", 179: "SC0", 180: "SC1", 197: "G1",
};

/** API-Football season (start year, e.g. 2026) -> football-data folder ("2627"). */
export function seasonCode(startYear: number): string {
  const a = String(startYear % 100).padStart(2, "0"), b = String((startYear + 1) % 100).padStart(2, "0");
  return `${a}${b}`;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); if (row.some((x) => x.trim() !== "")) rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.replace(/^﻿/, "").trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])));
}

/** dd/mm/yy or dd/mm/yyyy -> Date (UTC noon; time of day doesn't matter for decay). */
export function parseFdDate(s: string): Date | null {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1]), 12));
}

export interface NamedResult { home: string; away: string; hg: number; ag: number; date: Date; hh?: number; ha?: number }

export function csvToResults(text: string): NamedResult[] {
  const out: NamedResult[] = [];
  for (const r of parseCsv(text)) {
    const hg = Number(r.FTHG ?? r.HG), ag = Number(r.FTAG ?? r.AG);
    const date = parseFdDate(r.Date ?? "");
    const home = r.HomeTeam ?? r.Home, away = r.AwayTeam ?? r.Away;
    if (!home || !away || !date || r.FTHG === "" || !Number.isFinite(hg) || !Number.isFinite(ag)) continue;
    const hh = r.HTHG === "" || r.HTHG == null ? undefined : Number(r.HTHG);
    const ha = r.HTAG === "" || r.HTAG == null ? undefined : Number(r.HTAG);
    out.push({ home, away, hg, ag, date, ...(Number.isFinite(hh) && Number.isFinite(ha) ? { hh, ha } : {}) });
  }
  return out;
}

export async function fetchSeason(code: string, startYear: number): Promise<NamedResult[]> {
  const url = `https://www.football-data.co.uk/mmz4281/${seasonCode(startYear)}/${code}.csv`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Matchday personal model)" }, cache: "no-store" });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`football-data ${code} ${seasonCode(startYear)}: HTTP ${res.status}`);
  return csvToResults(await res.text());
}

/** Turn named results into the numeric form fitLeague() needs, returning the name<->index maps. */
export function indexResults(named: NamedResult[]): { results: Result[]; names: string[] } {
  const idx = new Map<string, number>();
  const id = (n: string) => { if (!idx.has(n)) idx.set(n, idx.size); return idx.get(n)!; };
  const results = named.map((r) => ({ home: id(r.home), away: id(r.away), hg: r.hg, ag: r.ag, date: r.date }));
  return { results, names: [...idx.keys()] };
}

/** Share of goals scored before half-time across these results (default 0.45 if no HT data). */
export function firstHalfShare(named: NamedResult[]): number {
  let h1 = 0, all = 0;
  for (const r of named) if (r.hh != null && r.ha != null) { h1 += r.hh + r.ha; all += r.hg + r.ag; }
  return all >= 100 ? Math.min(0.55, Math.max(0.35, h1 / all)) : 0.45;
}

/** Compact match history stored per team for the analysis bullets. */
export interface HistMatch { d: string; h: string; a: string; hg: number; ag: number; hh?: number; ha?: number }

export function teamHistory(named: NamedResult[], team: string, limit = 60): HistMatch[] {
  return named.filter((r) => r.home === team || r.away === team)
    .sort((x, y) => y.date.getTime() - x.date.getTime()).slice(0, limit)
    .map((r) => ({ d: r.date.toISOString().slice(0, 10), h: r.home, a: r.away, hg: r.hg, ag: r.ag, ...(r.hh != null ? { hh: r.hh, ha: r.ha } : {}) }));
}
