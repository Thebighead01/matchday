import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, valid } from "./lib/auth.ts";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/api/login") || pathname.startsWith("/api/cron")) return NextResponse.next();
  if (await valid(req.cookies.get(COOKIE)?.value, process.env.APP_SECRET)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
