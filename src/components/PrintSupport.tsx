import { assetUrl, type Settings } from "@/lib/settings";

/** Face imprimable : logo ou nom, phrase neutre, QR code de la page d'accueil, URL courte. */
export function SupportFace({ settings, qr, shortUrl, compact = false }: { settings: Settings; qr: string; shortUrl: string; compact?: boolean }) {
  const logo = assetUrl(settings.logo_asset_id);
  return (
    <div className="face">
      <div className="face-brand">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt={settings.establishment_name} style={{ maxHeight: compact ? "26mm" : "34mm", maxWidth: "100%" }} />
        ) : (
          <div className="face-name">{settings.establishment_name}</div>
        )}
      </div>
      <div className="face-tagline">Scannez pour retrouver Poptey</div>
      <div className="face-qr" dangerouslySetInnerHTML={{ __html: qr }} />
      <div className="face-url">{shortUrl}</div>
    </div>
  );
}

export const PRINT_CSS = `
  body { background: #fff; }
  .sheet { background: #fff; color: #2B1A12; font-family: ui-rounded, "Nunito", "Segoe UI", system-ui, sans-serif; margin: 0 auto; position: relative; overflow: hidden; }
  .face { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 4mm; padding: 8mm; box-sizing: border-box; position: relative; }
  .face-name { font-size: 15mm; font-weight: 900; letter-spacing: -.02em; color: var(--brand); text-shadow: 1.2mm 1.2mm 0 var(--accent); line-height: 1; }
  .face-tagline { font-size: 8mm; font-weight: 800; }
  .face-qr { background: #fff; border: 1.2mm solid #2B1A12; border-radius: 5mm; padding: 1mm; }
  .face-qr svg { display: block; width: 100%; height: 100%; }
  .face-url { font-size: 6mm; font-weight: 800; letter-spacing: .02em; background: var(--accent); padding: 1.5mm 5mm; border-radius: 99mm; }
  .dots::before, .dots::after { content: ""; position: absolute; border-radius: 50%; z-index: 0; }
  .face > * { position: relative; z-index: 1; }
  @media screen { .sheet { box-shadow: 0 2px 16px #0003; margin: 16px auto; } }
  @media print { .no-print { display: none !important; } .sheet { box-shadow: none; margin: 0; } }
`;
