import { NextResponse } from "next/server";
import { env } from "@/lib/env.ts";
import { runSync } from "@/lib/sync.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const log = await runSync(270_000);
  return NextResponse.json(log);
}
