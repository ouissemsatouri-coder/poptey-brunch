import Link from "next/link";
import { getCampaign, getPrizes, getPublicCampaign } from "@/lib/campaigns";
import { getSettings } from "@/lib/settings";
import { currentUser } from "@/lib/auth";
import { Rules } from "@/components/Rules";
import { RulesText } from "@/components/RulesText";

export const dynamic = "force-dynamic";
export const metadata = { title: "Règlement du jeu" };

export default async function RulesPage({ searchParams }: { searchParams: Promise<{ apercu?: string }> }) {
  const { apercu } = await searchParams;
  const settings = await getSettings();
  let campaign = null;
  if (apercu) {
    const user = await currentUser();
    if (user?.role === "admin") campaign = await getCampaign(apercu);
  }
  if (!campaign) campaign = (await getPublicCampaign()).campaign;
  return (
    <main className="prose">
      <p>
        <Link className="small-link" href="/">
          ← Accueil
        </Link>
      </p>
      {campaign?.rules_text.trim() ? (
        <RulesText campaign={campaign} />
      ) : campaign ? (
        <Rules campaign={campaign} prizes={await getPrizes(campaign.id)} establishment={settings.establishment_name} />
      ) : (
        <p>Aucun jeu n’est organisé en ce moment.</p>
      )}
    </main>
  );
}
