import { NextResponse } from "next/server";
import { db, must } from "@/lib/db.ts";
import { selectionLabel } from "@/lib/markets.ts";

export async function POST(req: Request) {
  const { stake, legs, booking_code, note } = await req.json();
  if (!Array.isArray(legs) || !legs.length) return NextResponse.json({ error: "No legs" }, { status: 400 });
  const priced = legs.every((l: any) => Number(l.price) > 1);
  const total = priced ? legs.reduce((a: number, l: any) => a * Number(l.price), 1) : null;
  const slip = must(await db().from("slips").insert({ stake: Number(stake) || 0, total_odds: total, booking_code: booking_code || null, note: note || null }).select("id").single(), "create slip") as any;
  must(await db().from("legs").insert(legs.map((l: any) => ({
    slip_id: slip.id, fixture_id: l.fixture_id, market: l.market, selection: l.selection,
    label: selectionLabel(l.market, l.selection), model_prob: Number(l.model_prob), price: Number(l.price) > 1 ? Number(l.price) : null,
  }))), "create legs");
  return NextResponse.json({ id: slip.id });
}
