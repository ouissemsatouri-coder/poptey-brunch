import { requireRole } from "@/lib/auth";
import { getSettings, displayShortUrl, publicHomeUrl } from "@/lib/settings";
import { qrSvg } from "@/lib/qr";
import { PRINT_CSS } from "@/components/PrintSupport";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chevalet de comptoir Poptey", robots: { index: false } };

/**
 * Chevalet : feuille A4 portrait pliée en deux dans la largeur. Deux faces de 210 × 148,5 mm ;
 * la face du haut est retournée pour être lisible une fois le chevalet posé.
 */
export default async function TentCard() {
  await requireRole("admin", "/admin/supports/chevalet");
  const settings = await getSettings();
  const qr = await qrSvg(publicHomeUrl());
  const shortUrl = displayShortUrl(settings);
  return (
    <main>
      <style>{`${PRINT_CSS}
        @page { size: A4 portrait; margin: 0; }
        .sheet { width: 210mm; height: 297mm; display: grid; grid-template-rows: 148.5mm 148.5mm; }
        .half { position: relative; overflow: hidden; background: #FFF6EC; }
        .half .face { flex-direction: row; gap: 10mm; justify-content: center; padding: 10mm 14mm; }
        .half .face-text { display: flex; flex-direction: column; gap: 5mm; align-items: center; max-width: 95mm; }
        .half .face-qr { width: 62mm; height: 62mm; flex: none; }
        .flip { transform: rotate(180deg); }
        .fold { position: absolute; left: 0; right: 0; top: 148.5mm; border-top: 0.4mm dashed #9a8574; z-index: 3; }
        .fold span { position: absolute; right: 4mm; top: -4mm; font-size: 3mm; color: #9a8574; background: #fff; padding: 0 1mm; }
        .stripe { position: absolute; left: 0; right: 0; height: 9mm; background: var(--accent); }
      `}</style>
      <div className="no-print" style={{ padding: 12, textAlign: "center" }}>
        <PrintButton label="Imprimer le chevalet" />{" "}
        <span style={{ marginLeft: 8 }}>A4, sans marges, de préférence sur papier épais. Pliez sur les pointillés et posez en « V » inversé.</span>
      </div>
      <div className="sheet" data-testid="sheet">
        {[true, false].map((flipped) => (
          <div key={String(flipped)} className={`half ${flipped ? "flip" : ""}`}>
            <div className="stripe" style={{ bottom: 0 }} />
            <TentFace settings={settings} qr={qr} shortUrl={shortUrl} />
          </div>
        ))}
        <div className="fold">
          <span>pliure</span>
        </div>
      </div>
    </main>
  );
}

function TentFace({ settings, qr, shortUrl }: { settings: Awaited<ReturnType<typeof getSettings>>; qr: string; shortUrl: string }) {
  // Réutilise la face standard, disposée en ligne (texte à gauche, QR à droite)
  return (
    <div className="face">
      <div className="face-text">
        <SupportFaceText settings={settings} shortUrl={shortUrl} />
      </div>
      <div className="face-qr" dangerouslySetInnerHTML={{ __html: qr }} />
    </div>
  );
}

function SupportFaceText({ settings, shortUrl }: { settings: Awaited<ReturnType<typeof getSettings>>; shortUrl: string }) {
  const logo = settings.logo_asset_id ? `/api/assets/${settings.logo_asset_id}` : null;
  return (
    <>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt={settings.establishment_name} style={{ maxHeight: "28mm", maxWidth: "90mm" }} />
      ) : (
        <div className="face-name" style={{ fontSize: "13mm" }}>{settings.establishment_name}</div>
      )}
      <div className="face-tagline">Scannez pour retrouver Poptey</div>
      <div className="face-url">{shortUrl}</div>
    </>
  );
}

