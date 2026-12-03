import { NextResponse } from "next/server";
import { currentUser, type Role, type SessionUser } from "./auth";

/** Vérifie la session pour une route API. Le rôle « staff » est accepté pour la validation des gains ; « admin » partout. */
export async function apiUser(role: Role): Promise<SessionUser | NextResponse> {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "auth", message: "Connexion requise." }, { status: 401 });
  if (role === "admin" && user.role !== "admin")
    return NextResponse.json({ error: "forbidden", message: "Accès réservé à l’administrateur." }, { status: 403 });
  return user;
}
