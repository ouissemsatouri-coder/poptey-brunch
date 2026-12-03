import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { StateBadge } from "@/components/StateBadge";
import { getPublicCampaign, getPrizes, missingForActivation, campaignState, listCampaigns } from "@/lib/campaigns";
import { campaignStats, googleClicks } from "@/lib/stats";
import { getSettings, isDemoGoogleUrl, publicBaseUrl } from "@/lib/settings";
import { formatDateTime } from "@/lib/time";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administration Poptey", robots: { index: false } };

export default async function AdminHome() {
  const user = await requireRole("admin", "/admin");
  const [settings, { campaign, state }, clicks, campaigns] = await Promise.all([
    getSettings(),
    getPublicCampaign(),
    googleClicks(),
    listCampaigns(),
  ]);
  const stats = campaign ? await campaignStats(campaign.id) : null;
  const missing = campaign ? missingForActivation(campaign, await getPrizes(campaign.id)) : [];
  const defaultPwd = await query<{ email: string }>("SELECT email FROM users WHERE email LIKE '%@poptey.local'");

  const todo: string[] = [];
  if (isDemoGoogleUrl(settings.google_review_url)) todo.push("Renseigner le vrai lien d’avis Google (Réglages).");
  if (!settings.logo_asset_id) todo.push("Téléverser le logo Poptey Brunch (Réglages) — à défaut, le nom est affiché.");
  if (/localhost|127\.0\.0\.1/.test(publicBaseUrl())) todo.push("Définir PUBLIC_BASE_URL (URL publique) dans les variables d’environnement, puis réimprimer les supports.");
  if (defaultPwd.length) todo.push("Remplacer les comptes de démonstration @poptey.local par de vrais comptes (Équipe).");
  if (campaign && missing.length) todo.push(`Compléter le règlement de « ${campaign.name} » (${missing.length} élément(s)).`);
  if (campaigns.some((c) => /démo/i.test(c.name))) todo.push("Adapter les lots, stocks et poids de la campagne de démonstration.");

  return (
    <Shell user={user} current="/admin">
      <main className="container">
        <h1>Tableau de bord</h1>
        {todo.length > 0 && (
          <div className="missing" style={{ marginBottom: 18 }}>
            <strong>À finaliser avant l’ouverture au public</strong>
            <ul>
              {todo.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        <section className="panel">
          <h2>Campagne présentée au public</h2>
          {campaign && state ? (
            <p>
              <Link href={`/admin/campagnes/${campaign.id}`}>
                <strong>{campaign.name}</strong>
              </Link>{" "}
              <StateBadge state={state} /> · du {formatDateTime(campaign.starts_at)} au {formatDateTime(campaign.ends_at)} · mode{" "}
              {campaign.entry_mode === "direct" ? "accès direct" : "code comptoir"}
            </p>
          ) : (
            <p>
              Aucune campagne active. <Link href="/admin/campagnes">Créer ou activer une campagne</Link>
            </p>
          )}
        </section>
        {stats && (
          <div className="grid" style={{ marginBottom: 18 }}>
            <div className="stat"><div className="n">{stats.plays}</div><div className="l">Participations</div></div>
            <div className="stat"><div className="n">{stats.wins}</div><div className="l">Lots attribués</div></div>
            <div className="stat"><div className="n">{stats.redeemed}</div><div className="l">Lots retirés</div></div>
            <div className="stat"><div className="n">{stats.perPrize.filter((p) => !p.is_losing).reduce((s, p) => s + (p.stock_remaining ?? 0), 0)}</div><div className="l">Lots restants en stock</div></div>
          </div>
        )}
        <section className="panel">
          <h2>Clics vers Google</h2>
          <p className="hint" style={{ marginTop: 0 }}>
            Nombre de clics sur le bouton « Donner mon avis sur Google ». Un clic n’est pas un avis publié. Ce compteur est
            agrégé par jour et n’est relié ni au jeu ni à un visiteur.
          </p>
          <div className="grid">
            <div className="stat"><div className="n" data-testid="clicks-today">{clicks.today}</div><div className="l">Clics vers Google aujourd’hui</div></div>
            <div className="stat"><div className="n">{clicks.last7}</div><div className="l">Clics vers Google sur 7 jours</div></div>
            <div className="stat"><div className="n">{clicks.total}</div><div className="l">Clics vers Google au total</div></div>
          </div>
        </section>
        <section className="panel">
          <h2>Toutes les campagnes</h2>
          <ul>
            {campaigns.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/campagnes/${c.id}`}>{c.name}</Link> <StateBadge state={campaignState(c)} />
              </li>
            ))}
          </ul>
        </section>
      </main>
    </Shell>
  );
}
