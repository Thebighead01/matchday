import { NextResponse } from "next/server";
import { fixtureById } from "@/lib/predict.ts";
import { runResearch } from "@/lib/research.ts";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const f = await fixtureById(id);
  if (!f) return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
  try {
    return NextResponse.json(await runResearch(id, f));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
