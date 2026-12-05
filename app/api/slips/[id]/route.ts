import { NextResponse } from "next/server";
import { db, must } from "@/lib/db.ts";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const body = await req.json();
  const patch: Record<string, unknown> = {};
  if ("booking_code" in body) patch.booking_code = body.booking_code || null;
  if ("stake" in body) patch.stake = Number(body.stake) || 0;
  if ("note" in body) patch.note = body.note || null;
  must(await db().from("slips").update(patch).eq("id", id), "update slip");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  must(await db().from("slips").delete().eq("id", Number((await params).id)), "delete slip");
  return NextResponse.json({ ok: true });
}
