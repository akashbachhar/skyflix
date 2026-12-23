import { NextResponse } from "next/server";
import { authEnabled, safeEqual, SESSION_COOKIE, sessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  if (!authEnabled()) return NextResponse.json({ ok: true });

  const body = (await request.json().catch(() => ({}))) as { password?: unknown };
  const password = typeof body.password === "string" ? body.password : "";

  if (!safeEqual(password, process.env.SKYFLIX_PASSWORD!)) {
    await new Promise((r) => setTimeout(r, 600)); // slow down guessing
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return res;
}
