import { queryOne } from "./db";

export type Settings = {
  establishment_name: string;
  google_review_url: string;
  logo_asset_id: string | null;
  brand_primary: string;
  brand_accent: string;
  short_url: string;
};

export async function getSettings(): Promise<Settings> {
  const row = await queryOne<Settings>(
    `SELECT establishment_name, google_review_url, logo_asset_id, brand_primary, brand_accent, short_url
       FROM settings WHERE id = 1`,
  );
  if (!row) throw new Error("Réglages absents : lancez npm run db:migrate");
  return row;
}

/** URL publique stable encodée dans le QR code de comptoir */
export function publicBaseUrl(): string {
  // RENDER_EXTERNAL_URL : adresse fournie automatiquement par Render (déploiement de test)
  return (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/+$/, "");
}
export function publicHomeUrl(): string {
  return `${publicBaseUrl()}/`;
}

/** URL courte affichée sur les supports imprimés */
export function displayShortUrl(settings: Settings): string {
  if (settings.short_url.trim()) return settings.short_url.trim();
  return publicBaseUrl().replace(/^https?:\/\//, "");
}

export function isDemoGoogleUrl(url: string): boolean {
  return !url || /DEMO|EXEMPLE|example/i.test(url);
}

export function assetUrl(id: string | null | undefined): string | null {
  return id ? `/api/assets/${id}` : null;
}
