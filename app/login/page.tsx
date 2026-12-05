"use client";
import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = "/";
    else { const j = await r.json().catch(() => ({})); setErr(j.error || "Sign-in failed."); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="card" style={{ maxWidth: 380, margin: "60px auto", display: "grid", gap: 12 }}>
      <h1 style={{ fontSize: 32 }}>Sign in</h1>
      <label htmlFor="pw" className="mute small">Password</label>
      <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      <button className="primary" disabled={busy}>{busy ? "Checking…" : "Enter"}</button>
      {err && <p role="alert" style={{ color: "var(--red)", margin: 0 }}>{err}</p>}
    </form>
  );
}
