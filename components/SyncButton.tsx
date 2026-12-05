"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function SyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function run() {
    setBusy(true); setMsg("Syncing… this can take a few minutes on the free API plan (10 requests/minute).");
    try {
      const r = await fetch("/api/sync", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Sync failed");
      setMsg([...j.steps, ...j.errors.map((e: string) => `⚠ ${e}`), `API calls: ${j.apiCalls}${j.remainingToday != null ? `, ${j.remainingToday} left today` : ""}`, j.done ? "" : "Not finished: run sync again."].filter(Boolean).join(" · "));
      router.refresh();
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  }
  return (
    <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
      <button onClick={run} disabled={busy} className="primary">{busy ? "Syncing…" : "Sync data"}</button>
      {msg && <span className="small mute" role="status" style={{ maxWidth: 520, textAlign: "right" }}>{msg}</span>}
    </div>
  );
}
