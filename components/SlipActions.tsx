"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function SlipActions({ id, code }: { id: number; code: string | null }) {
  const router = useRouter();
  const [c, setC] = useState(code ?? "");
  const [confirm, setConfirm] = useState(false);
  async function saveCode() {
    await fetch(`/api/slips/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ booking_code: c }) });
    router.refresh();
  }
  async function del() {
    await fetch(`/api/slips/${id}`, { method: "DELETE" });
    router.refresh();
  }
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <input aria-label="Booking code" placeholder="Booking code" value={c} onChange={(e) => setC(e.target.value)} onBlur={saveCode} style={{ width: 140 }} />
      {confirm
        ? <><button onClick={del} style={{ color: "var(--red)" }}>Delete slip</button><button onClick={() => setConfirm(false)}>Keep</button></>
        : <button onClick={() => setConfirm(true)} aria-label="Delete slip">Delete</button>}
    </div>
  );
}
