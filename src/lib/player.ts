import { cookies } from "next/headers";
import { publicBaseUrl } from "./settings";
import { randomToken } from "./codes";

/** Jeton anonyme de navigateur : aucune donnée personnelle, sert uniquement à limiter les doublons simples. */
export const PLAYER_COOKIE = "poptey_joueur";

export async function getPlayerToken(): Promise<string | null> {
  const jar = await cookies();
  const v = jar.get(PLAYER_COOKIE)?.value;
  return v && /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
}

export async function ensurePlayerToken(): Promise<string> {
  const existing = await getPlayerToken();
  if (existing) return existing;
  const token = randomToken(24);
  const jar = await cookies();
  jar.set(PLAYER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && publicBaseUrl().startsWith("https"),
    path: "/",
    maxAge: 400 * 24 * 3600,
  });
  return token;
}
