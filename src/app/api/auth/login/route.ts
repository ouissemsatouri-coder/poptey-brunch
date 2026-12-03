import { NextResponse } from "next/server";
import { publicBaseUrl } from "@/lib/settings";
import { createSession, SESSION_COOKIE, SESSION_MAX_AGE, verifyCredentials } from "@/lib/auth";

export const dynamic = "force-dynamic";

function safeNext(v: unknown, role: string) {
  const s = typeof v === "string" ? v : "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  return role === "admin" ? "/admin" : "/personnel";
}

export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const user = await verifyCredentials(email, password);
  const origin = new URL(req.url);
  if (!user) {
    await new Promise((r) => setTimeout(r, 400)); // ralentit les essais
    const url = new URL("/connexion", origin);
    url.searchParams.set("erreur", "1");
    const suite = form.get("suite");
    if (typeof suite === "string") url.searchParams.set("suite", suite);
    return NextResponse.redirect(url, 303);
  }
  const token = await createSession(user.id);
  let next = safeNext(form.get("suite"), user.role);
  if (user.role !== "admin" && next.startsWith("/admin")) next = "/personnel";
  const res = NextResponse.redirect(new URL(next, origin), 303);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: publicBaseUrl().startsWith("https"),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
