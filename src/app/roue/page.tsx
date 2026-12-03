import Link from "next/link";
import { getSettings } from "@/lib/settings";
import { getGameStatus } from "@/lib/game";
import { getPlayerToken } from "@/lib/player";
import { winQrSvg } from "@/lib/winqr";
import { Wheel } from "@/components/Wheel";
import { WinCard } from "@/components/WinCard";
import { Brand } from "@/components/Brand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Roue Poptey" };

/** Page du jeu, accessible directement : aucune étape préalable (ni avis, ni clic Google). */
export default async function WheelPage() {
  const [settings, token] = await Promise.all([getSettings(), getPlayerToken()]);
  const status = await getGameStatus(token);
  const initialPlay = status.lastPlay ? { ...status.lastPlay, qrSvg: await winQrSvg(status.lastPlay.redemptionCode) } : null;
  const otherWins = await Promise.all(
    status.pendingWins
      .filter((w) => w.id !== status.lastPlay?.id)
      .map(async (w) => ({ ...w, qrSvg: await winQrSvg(w.redemptionCode) })),
  );

  return (
    <main className="public wheel-page">
      <div className="public-inner">
        <div>
          <Link href="/" aria-label={`Retour à l’accueil ${settings.establishment_name}`} style={{ display: "inline-block" }}>
            <Brand settings={settings} small as="div" />
          </Link>
        </div>
        <h1>La roue Poptey</h1>
        {status.open && status.campaign ? (
          <>
            <p style={{ margin: 0 }}>Jeu gratuit et sans obligation d’achat. Tentez votre chance !</p>
            <Wheel segments={status.segments} entryMode={status.campaign.entryMode} initialPlay={initialPlay} />
            {status.campaign.entryMode === "direct" ? (
              <p className="fine">
                Une participation par navigateur. Cette limite sert uniquement à éviter les doublons simples : elle ne garantit pas
                une participation unique par personne. Aucun compte, e-mail ni numéro de téléphone n’est demandé.
              </p>
            ) : (
              <p className="fine">Chaque code de participation ne peut être utilisé qu’une seule fois.</p>
            )}
            <Link className="small-link" href="/reglement">
              Règlement du jeu
            </Link>
          </>
        ) : (
          <div className="card result-card" data-testid="closed">
            <p style={{ margin: 0, fontWeight: 700 }}>{status.message}</p>
          </div>
        )}
        {otherWins.length > 0 && (
          <section style={{ width: "100%", marginTop: 16 }}>
            <h2 style={{ fontSize: "1.2rem" }}>Vos gains à retirer</h2>
            {otherWins.map((w) => (
              <div key={w.id} style={{ marginBottom: 14 }}>
                <WinCard win={w} />
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
