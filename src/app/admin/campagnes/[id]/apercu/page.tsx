import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getCampaign, getPrizes, wheelSegments, toOutcome } from "@/lib/campaigns";
import { effectiveProbabilities } from "@/lib/draw";
import { getSettings } from "@/lib/settings";
import { Wheel } from "@/components/Wheel";
import { Brand } from "@/components/Brand";
import { GoogleReviewButton } from "@/components/GoogleReviewButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aperçu de campagne", robots: { index: false } };

/** Aperçu administrateur : page d'accueil + roue avec un tirage simulé, rien n'est enregistré. */
export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRole("admin", `/admin/campagnes/${id}/apercu`);
  const c = await getCampaign(id);
  if (!c) notFound();
  const [prizes, settings] = await Promise.all([getPrizes(id), getSettings()]);
  const probs = effectiveProbabilities(prizes.map(toOutcome), c.draw_mode);
  const weights = Object.fromEntries([...probs.entries()].map(([k, v]) => [k, v]));
  return (
    <main className="public wheel-page">
      <div className="public-inner">
        <p className="notice notice-error" style={{ textAlign: "center" }}>
          APERÇU de « {c.name} » : les tirages sont simulés et ne sont pas enregistrés. <Link href={`/admin/campagnes/${id}`}>Retour</Link>
        </p>
        <Brand settings={settings} />
        <h1 style={{ fontSize: "1.5rem" }}>Comment s’est passée votre visite chez Poptey{"\u00A0"}?</h1>
        <GoogleReviewButton url="" />
        <span className="text-link">Jouer à la roue Poptey</span>
        <hr style={{ width: "100%", border: 0, borderTop: "2px dashed var(--line)" }} />
        <h2>La roue Poptey</h2>
        <Wheel segments={wheelSegments(prizes, c.draw_mode)} entryMode="direct" initialPlay={null} preview={{ weights }} />
      </div>
    </main>
  );
}
