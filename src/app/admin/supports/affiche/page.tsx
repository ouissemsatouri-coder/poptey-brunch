import { requireRole } from "@/lib/auth";
import { getSettings, displayShortUrl, publicHomeUrl } from "@/lib/settings";
import { qrSvg } from "@/lib/qr";
import { SupportFace, PRINT_CSS } from "@/components/PrintSupport";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiche A5 Poptey", robots: { index: false } };

export default async function PosterA5() {
  await requireRole("admin", "/admin/supports/affiche");
  const settings = await getSettings();
  const qr = await qrSvg(publicHomeUrl());
  return (
    <main>
      <style>{`${PRINT_CSS}
        @page { size: A5 portrait; margin: 0; }
        .sheet { width: 148mm; height: 210mm; }
        .sheet .face-qr { width: 82mm; height: 82mm; }
        .poster-bg { position: absolute; inset: 0; z-index: 0;
          background: radial-gradient(circle at 0 0, var(--accent) 0 28mm, transparent 28.2mm),
                      radial-gradient(circle at 100% 100%, #8EE3C8 0 32mm, transparent 32.2mm),
                      radial-gradient(circle at 100% 0, #FF8FB1 0 16mm, transparent 16.2mm), #FFF6EC; }`}</style>
      <div className="no-print" style={{ padding: 12, textAlign: "center" }}>
        <PrintButton label="Imprimer l’affiche A5" /> <span style={{ marginLeft: 8 }}>Format A5, sans marges. Dans la fenêtre d’impression, choisissez « A5 » et « Aucune marge ».</span>
      </div>
      <div className="sheet" data-testid="sheet">
        <div className="poster-bg" />
        <SupportFace settings={settings} qr={qr} shortUrl={displayShortUrl(settings)} />
      </div>
    </main>
  );
}
