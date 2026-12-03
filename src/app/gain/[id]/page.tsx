import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlayById } from "@/lib/game";
import { getSettings } from "@/lib/settings";
import { winQrSvg } from "@/lib/winqr";
import { WinCard } from "@/components/WinCard";
import { Brand } from "@/components/Brand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon gain Poptey", robots: { index: false } };

export default async function GainPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [play, settings] = await Promise.all([getPlayById(id), getSettings()]);
  if (!play || !play.isWin) notFound();
  return (
    <main className="public">
      <div className="public-inner" style={{ gap: 14 }}>
        <Brand settings={settings} />
        <WinCard win={{ ...play, qrSvg: await winQrSvg(play.redemptionCode) }} showPermalink={false} />
        <Link className="small-link" href="/roue">
          Retour à la roue
        </Link>
      </div>
    </main>
  );
}
