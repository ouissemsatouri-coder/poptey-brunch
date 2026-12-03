import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { getPublicCampaign } from "@/lib/campaigns";
import { Brand } from "@/components/Brand";
import { GoogleReviewButton } from "@/components/GoogleReviewButton";

export const dynamic = "force-dynamic";

/**
 * Page d'accueil ouverte par le QR code de comptoir. Son URL (« / ») ne change jamais,
 * quelle que soit la campagne en cours.
 */
export default async function Home() {
  const [settings, { state }] = await Promise.all([getSettings(), getPublicCampaign()]);
  return (
    <main className="public home">
      <div className="public-inner">
        <Brand settings={settings} />
        <h1>Comment s’est passée votre visite chez Poptey{"\u00A0"}?</h1>
        <GoogleReviewButton url={settings.google_review_url} />
        <Link className="text-link" href="/roue">
          Jouer à la roue Poptey
        </Link>
        {state === "live" && (
          <Link className="small-link" href="/reglement">
            Règlement du jeu
          </Link>
        )}
      </div>
    </main>
  );
}
