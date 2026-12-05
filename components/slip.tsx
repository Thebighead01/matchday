"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export interface Leg {
  fixture_id: number; market: string; selection: string; label: string;
  match: string; league: string; kickoff: string; model_prob: number; price: number | null;
}

interface SlipCtx { legs: Leg[]; add: (l: Leg) => void; remove: (i: number) => void; clear: () => void; setPrice: (i: number, p: number | null) => void }
const Ctx = createContext<SlipCtx | null>(null);
const KEY = "matchday-slip-v1";

export function SlipProvider({ children }: { children: ReactNode }) {
  const [legs, setLegs] = useState<Leg[]>([]);
  useEffect(() => { try { const s = localStorage.getItem(KEY); if (s) setLegs(JSON.parse(s)); } catch {} }, []);
  const save = (l: Leg[]) => { setLegs(l); try { localStorage.setItem(KEY, JSON.stringify(l)); } catch {} };
  return (
    <Ctx.Provider value={{
      legs,
      // one selection per match, as bookmakers don't allow same-match legs in a normal accumulator
      add: (l) => save([...legs.filter((x) => x.fixture_id !== l.fixture_id), l]),
      remove: (i) => save(legs.filter((_, j) => j !== i)),
      clear: () => save([]),
      setPrice: (i, p) => save(legs.map((x, j) => (j === i ? { ...x, price: p } : x))),
    }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSlip() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSlip outside provider");
  return c;
}

export function slipText(legs: Leg[]) {
  const priced = legs.every((l) => l.price && l.price > 1);
  const total = legs.reduce((a, l) => a * (l.price || 1), 1);
  return legs.map((l, i) => `${i + 1}. ${l.match} (${l.league}) — ${l.label}${l.price ? ` @ ${l.price.toFixed(2)}` : ""}`).join("\n") + `\nTotal odds: ${priced ? total.toFixed(2) : "n/a"}`;
}

export function SlipDrawer() {
  const { legs, remove, clear, setPrice } = useSlip();
  const [open, setOpen] = useState(false);
  const [stake, setStake] = useState("1000");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const prob = legs.reduce((a, l) => a * l.model_prob, 1);
  const priced = legs.length > 0 && legs.every((l) => l.price && l.price > 1);
  const odds = legs.reduce((a, l) => a * (l.price || 1), 1);

  async function saveSlip() {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/slips", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stake: Number(stake) || 0, legs, booking_code: code }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Save failed");
      setMsg("Saved to tracker."); clear(); setCode("");
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(slipText(legs)); setMsg("Copied."); } catch { setMsg("Copy blocked by the browser."); }
  }

  if (!open) return <button className="slipbtn lamp" onClick={() => setOpen(true)}>Slip · {legs.length}</button>;
  return (
    <aside className="drawer" aria-label="Bet slip">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontSize: 24 }}>Bet slip</h2>
        <button onClick={() => setOpen(false)} aria-label="Close slip">Close</button>
      </div>
      {!legs.length && <p className="mute">Add selections from a match page.</p>}
      <ul>
        {legs.map((l, i) => (
          <li key={`${l.fixture_id}-${l.market}-${l.selection}`}>
            <span><b>{l.match}</b><br /><span className="small mute">{l.label} · model {(l.model_prob * 100).toFixed(0)}%</span></span>
            <input aria-label="Price" type="number" step="0.01" min="1" inputMode="decimal" style={{ width: 76 }} value={l.price ?? ""} placeholder="odds"
              onChange={(e) => setPrice(i, Number(e.target.value) > 1 ? Number(e.target.value) : null)} />
            <button onClick={() => remove(i)} aria-label="Remove leg">✕</button>
          </li>
        ))}
      </ul>
      {legs.length > 0 && <>
        <div className="sum">
          <div><span className="small mute">Total odds</span><b className="num">{priced ? odds.toFixed(2) : "–"}</b></div>
          <div><span className="small mute">Model: all land</span><b className="num">{(prob * 100).toFixed(1)}%</b></div>
        </div>
        {priced && <p className="small" style={{ margin: "0 0 8px" }}>
          Expected return per ₦1,000: <b className="num">₦{Math.round(prob * odds * 1000).toLocaleString()}</b>
          {prob * odds < 1 ? " — negative expected value." : " — positive on the model's numbers."}
        </p>}
        {legs.length > 3 && <p className="note">Each extra leg multiplies the bookmaker's margin. Long accumulators rarely have value.</p>}
        <div style={{ display: "grid", gap: 8 }}>
          <label className="small mute">Stake (₦)<input type="number" min="0" inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} style={{ width: "100%" }} /></label>
          <label className="small mute">SportyBet booking code (optional)<input value={code} onChange={(e) => setCode(e.target.value)} style={{ width: "100%" }} /></label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={copy}>Copy for SportyBet</button>
            <button className="primary" onClick={saveSlip} disabled={busy}>{busy ? "Saving…" : "Save to tracker"}</button>
            <button onClick={clear}>Clear</button>
          </div>
        </div>
      </>}
      {msg && <p className="small" role="status">{msg}</p>}
    </aside>
  );
}
