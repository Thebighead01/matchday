import { NextResponse } from "next/server";
import { COOKIE, token } from "@/lib/auth.ts";
import { env } from "@/lib/env.ts";

export async function POST(req: Request) {
  const { password } = await req.json().catch(() => ({}));
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  let expected: string, secret: string;
  try { expected = env.appPassword().trim(); secret = env.appSecret(); }
  catch (e: any) { return NextResponse.json({ error: `Server not configured: ${e.message}` }, { status: 500 }); }
  if (!password || String(password).trim() !== expected) return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await token(secret), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 60 });
  return res;
}
