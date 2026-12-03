import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { Flash } from "@/components/Flash";
import { StateBadge } from "@/components/StateBadge";
import { campaignState, listCampaigns } from "@/lib/campaigns";
import { dateToParisInput, formatDateTime } from "@/lib/time";
import { createCampaign } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campagnes – Poptey", robots: { index: false } };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("admin", "/admin/campagnes");
  const { ok, err } = await searchParams;
  const campaigns = await listCampaigns();
  const start = new Date();
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 30 * 24 * 3600 * 1000);
  return (
    <Shell user={user} current="/admin/campagnes">
      <main className="container">
        <h1>Campagnes</h1>
        <Flash ok={ok} err={err} />
        <section className="panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>Nom</th>
                <th>Statut</th>
                <th>Période (heure de Paris)</th>
                <th>Mode</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/admin/campagnes/${c.id}`}>{c.name}</Link>
                  </td>
                  <td>
                    <StateBadge state={campaignState(c)} />
                  </td>
                  <td>
                    {formatDateTime(c.starts_at)} → {formatDateTime(c.ends_at)}
                  </td>
                  <td>{c.entry_mode === "direct" ? "Accès direct" : "Code comptoir"}</td>
                </tr>
              ))}
              {campaigns.length === 0 && (
                <tr>
                  <td colSpan={4}>Aucune campagne.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
        <section className="panel">
          <h2>Nouvelle campagne</h2>
          <form className="form" action={createCampaign}>
            <label>
              Nom
              <input type="text" name="name" required placeholder="Roue de l’hiver" />
            </label>
            <div className="two">
              <label>
                Début (heure de Paris)
                <input type="datetime-local" name="starts_at" defaultValue={dateToParisInput(start)} required />
              </label>
              <label>
                Fin (heure de Paris)
                <input type="datetime-local" name="ends_at" defaultValue={dateToParisInput(end)} required />
              </label>
            </div>
            <div className="two">
              <label>
                Mode de participation
                <select name="entry_mode" defaultValue="direct">
                  <option value="direct">Accès direct (1 participation par navigateur)</option>
                  <option value="code">Code à usage unique remis au comptoir</option>
                </select>
              </label>
              <label>
                Validité des gains (jours)
                <input type="number" name="prize_validity_days" min={1} max={365} defaultValue={30} required />
              </label>
            </div>
            <p className="hint">La campagne est créée en brouillon. Ajoutez les lots et le règlement, prévisualisez, puis activez-la.</p>
            <button className="btn-admin" type="submit">
              Créer la campagne
            </button>
          </form>
        </section>
      </main>
    </Shell>
  );
}
