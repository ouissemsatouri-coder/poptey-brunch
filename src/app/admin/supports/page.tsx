import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { getSettings, displayShortUrl, publicHomeUrl } from "@/lib/settings";
import { qrSvg } from "@/lib/qr";

export const dynamic = "force-dynamic";
export const metadata = { title: "Supports imprimables – Poptey", robots: { index: false } };

export default async function SupportsPage() {
  const user = await requireRole("admin", "/admin/supports");
  const settings = await getSettings();
  const url = publicHomeUrl();
  const qr = await qrSvg(url);
  return (
    <Shell user={user} current="/admin/supports">
      <main className="container">
        <h1>Supports imprimables</h1>
        <section className="panel">
          <h2>QR code public de comptoir</h2>
          <div className="row" style={{ alignItems: "flex-start", gap: 24 }}>
            <div style={{ width: 160 }} dangerouslySetInnerHTML={{ __html: qr }} />
            <div>
              <p style={{ marginTop: 0 }}>
                Adresse encodée : <code data-testid="qr-url">{url}</code>
                <br />
                URL courte imprimée : <strong>{displayShortUrl(settings)}</strong>
              </p>
              <p className="hint">
                Cette adresse ne dépend d’aucune campagne : changer de campagne ne nécessite pas de réimprimer. Elle provient de la
                variable PUBLIC_BASE_URL ; si vous changez de nom de domaine, réimprimez les supports.
              </p>
              <a className="btn-admin secondary" href="/api/qr.svg" download="qr-poptey.svg">
                Télécharger le QR code (SVG)
              </a>
            </div>
          </div>
        </section>
        <div className="two">
          <section className="panel">
            <h2>Affiche A5</h2>
            <iframe src="/admin/supports/affiche" title="Aperçu de l’affiche A5" style={{ width: "100%", height: 560, border: "1px solid var(--line)", borderRadius: 12 }} />
            <p>
              <a className="btn-admin" href="/admin/supports/affiche" target="_blank">
                Ouvrir et imprimer l’affiche
              </a>
            </p>
          </section>
          <section className="panel">
            <h2>Chevalet de comptoir (A4 plié)</h2>
            <iframe src="/admin/supports/chevalet" title="Aperçu du chevalet" style={{ width: "100%", height: 560, border: "1px solid var(--line)", borderRadius: 12 }} />
            <p>
              <a className="btn-admin" href="/admin/supports/chevalet" target="_blank">
                Ouvrir et imprimer le chevalet
              </a>
            </p>
          </section>
        </div>
      </main>
    </Shell>
  );
}
