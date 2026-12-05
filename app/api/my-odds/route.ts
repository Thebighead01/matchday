import { NextResponse } from "next/server";
import { db, must } from "@/lib/db.ts";

// Save (or clear, when price is empty) your own SportyBet price for one selection.
export async function POST(req: Request) {
  const { fixture_id, market, selection, price } = await req.json();
  if (!fixture_id || !market || !selection) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const p = Number(price);
  if (p > 1) must(await db().from("my_odds").upsert({ fixture_id, market, selection, price: p, updated_at: new Date().toISOString() }, { onConflict: "fixture_id,market,selection" }), "save odds");
  else must(await db().from("my_odds").delete().match({ fixture_id, market, selection }), "clear odds");
  return NextResponse.json({ ok: true });
}
