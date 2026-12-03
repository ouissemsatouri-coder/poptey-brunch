import { randomInt, createHash, randomBytes } from "node:crypto";

// Sans 0/O, 1/I/L pour éviter les confusions à la saisie
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomChars(n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Code de retrait d'un gain : POP-XXXX-XXXX */
export function newRedemptionCode(): string {
  return `POP-${randomChars(4)}-${randomChars(4)}`;
}

/** Code de participation (mode comptoir) : 8 caractères, affichés XXXX-XXXX */
export function newEntryCode(): string {
  return `${randomChars(4)}-${randomChars(4)}`;
}

/** Normalise une saisie : majuscules, sans espaces, avec tiret(s) remis en place. */
export function normalizeEntryCode(input: string): string {
  const raw = (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length !== 8) return raw;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeRedemptionCode(input: string): string {
  let value = (input ?? "").trim();
  // Le QR code contient une URL …/personnel?code=POP-XXXX-XXXX
  const m = /[?&]code=([^&#\s]+)/i.exec(value);
  if (m) value = decodeURIComponent(m[1]);
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("POP") ? raw.slice(3) : raw;
  if (body.length !== 8) return value.toUpperCase();
  return `POP-${body.slice(0, 4)}-${body.slice(4)}`;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}
