import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { Flash } from "@/components/Flash";
import { assetUrl, getSettings, isDemoGoogleUrl, publicHomeUrl } from "@/lib/settings";
import { saveSettings } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Réglages – Poptey", robots: { index: false } };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("admin", "/admin/reglages");
  const { ok, err } = await searchParams;
  const s = await getSettings();
  const logo = assetUrl(s.logo_asset_id);
  return (
    <Shell user={user} current="/admin/reglages">
      <main className="container narrow">
        <h1>Réglages de l’établissement</h1>
        <Flash ok={ok} err={err} />
        <form className="panel form" action={saveSettings}>
          <label>
            Nom de l’établissement
            <input type="text" name="establishment_name" defaultValue={s.establishment_name} required />
          </label>
          <label>
            Lien officiel de dépôt d’avis Google
            <span className="hint">
              Dans votre fiche Google Business Profile : « Demander des avis » → copier le lien (format https://g.page/r/…/review).
            </span>
            <input type="url" name="google_review_url" defaultValue={s.google_review_url} placeholder="https://g.page/r/XXXXXXXX/review" />
            {isDemoGoogleUrl(s.google_review_url) && <span className="hint" style={{ color: "var(--warn)" }}>⚠ Lien de démonstration : à remplacer.</span>}
          </label>
          <div className="two">
            <label>
              Couleur principale (boutons)
              <span className="hint">Choisissez une couleur foncée : le texte du bouton est blanc.</span>
              <input type="color" name="brand_primary" defaultValue={s.brand_primary} />
            </label>
            <label>
              Couleur d’accent
              <input type="color" name="brand_accent" defaultValue={s.brand_accent} />
            </label>
          </div>
          <label>
            Logo (PNG, JPEG ou WebP, 2 Mo maximum)
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="Logo actuel" style={{ maxHeight: 80, maxWidth: 200, objectFit: "contain" }} />
            ) : (
              <span className="hint">Aucun logo : le nom de l’établissement est affiché à la place.</span>
            )}
            <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" />
          </label>
          {logo && (
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400 }}>
              <input type="checkbox" name="remove_logo" /> Retirer le logo
            </label>
          )}
          <label>
            URL courte affichée sur les supports
            <span className="hint">Texte imprimé sous le QR code (ex. poptey.fr/avis). Laissez vide pour afficher l’adresse publique.</span>
            <input type="text" name="short_url" defaultValue={s.short_url} />
          </label>
          <p className="hint">
            Adresse encodée dans le QR code de comptoir : <code>{publicHomeUrl()}</code> (variable d’environnement PUBLIC_BASE_URL). Elle ne change
            pas d’une campagne à l’autre.
          </p>
          <button className="btn-admin" type="submit">
            Enregistrer
          </button>
        </form>
      </main>
    </Shell>
  );
}
