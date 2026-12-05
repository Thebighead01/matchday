import { NextResponse } from "next/server";
import { runSync } from "@/lib/sync.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await runSync(270_000, Array.isArray(body.steps) ? body.steps : undefined));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
