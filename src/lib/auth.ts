import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { query, queryOne } from "./db";
import { randomToken, sha256 } from "./codes";

export type Role = "admin" | "staff";
export type SessionUser = { id: string; email: string; name: string; role: Role };

export const SESSION_COOKIE = "poptey_session";
const SESSION_DAYS = 14;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyCredentials(email: string, password: string): Promise<SessionUser | null> {
  const user = await queryOne<SessionUser & { password_hash: string; active: boolean }>(
    "SELECT id, email, name, role, password_hash, active FROM users WHERE lower(email) = lower($1)",
    [email.trim()],
  );
  // Comparaison même si l'utilisateur n'existe pas (temps constant approximatif)
  const ok = await bcrypt.compare(password, user?.password_hash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
  if (!user || !ok || !user.active) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export async function createSession(userId: string): Promise<string> {
  const token = randomToken(32);
  await query(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [sha256(token + (process.env.SESSION_SECRET ?? "")), userId],
  );
  await query("DELETE FROM user_sessions WHERE expires_at < now()");
  return token;
}

export async function destroySession(token: string) {
  await query("DELETE FROM user_sessions WHERE token_hash = $1", [sha256(token + (process.env.SESSION_SECRET ?? ""))]);
}

export async function userFromToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  return queryOne<SessionUser>(
    `SELECT u.id, u.email, u.name, u.role
       FROM user_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
    [sha256(token + (process.env.SESSION_SECRET ?? ""))],
  );
}

export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return userFromToken(jar.get(SESSION_COOKIE)?.value);
}

/** Pour les pages : redirige vers la connexion, ou vers l'espace personnel si le rôle est insuffisant. */
export async function requireRole(role: Role, from = "/admin"): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) redirect(`/connexion?suite=${encodeURIComponent(from)}`);
  if (role === "admin" && user.role !== "admin") redirect("/acces-refuse");
  return user;
}

export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 3600;
