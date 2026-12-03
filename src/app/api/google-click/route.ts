import { query } from "@/lib/db";
import { parisDay } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Compteur agrégé « Clics vers Google » : aucun cookie lu, aucun lien avec le jeu. Un clic n'est pas un avis publié. */
export async function POST() {
  await query(
    `INSERT INTO google_clicks_daily (day, clicks) VALUES ($1, 1)
     ON CONFLICT (day) DO UPDATE SET clicks = google_clicks_daily.clicks + 1`,
    [parisDay()],
  );
  return new Response(null, { status: 204 });
}
