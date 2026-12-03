import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { Shell } from "@/components/Shell";
import { Flash } from "@/components/Flash";
import { StateBadge } from "@/components/StateBadge";
import { campaignState, getCampaign, getPrizes, missingForActivation, toOutcome, findOverlappingActive } from "@/lib/campaigns";
import { effectiveProbabilities, isDrawable } from "@/lib/draw";
import { RULES_VARIABLES } from "@/components/RulesText";
import { campaignStats } from "@/lib/stats";
import { assetUrl } from "@/lib/settings";
import { dateToParisInput, formatDateTime } from "@/lib/time";
import {
  addPrize,
  deleteCampaign,
  deletePrize,
  generateCodes,
  setCampaignStatus,
  updateCampaign,
  updatePrize,
  updateRules,
} from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campagne – Poptey", robots: { index: false } };

const pct = (x: number) => `${(x * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const { id } = await params;
  const user = await requireRole("admin", `/admin/campagnes/${id}`);
  const { ok, err } = await searchParams;
  const c = await getCampaign(id);
  if (!c) notFound();
  const [prizes, stats, overlap] = await Promise.all([getPrizes(id), campaignStats(id), findOverlappingActive(c)]);
  const state = campaignState(c);
  const missing = missingForActivation(c, prizes);
  const outcomes = prizes.map(toOutcome);
  const pool = c.draw_mode === "pool";
  const effective = effectiveProbabilities(outcomes, c.draw_mode);
  // « Au lancement » : en mode réserve, d'après les quantités initiales ; en mode poids, si tous les lots sont en stock
  const nominal = pool
    ? effectiveProbabilities(outcomes.map((o, i) => ({ ...o, stockRemaining: prizes[i].stock_initial ?? 0 })), "pool")
    : effectiveProbabilities(outcomes.map((o) => ({ ...o, stockRemaining: o.isLosing ? null : Math.max(1, o.stockRemaining ?? 0) })));
  const anyExhausted = prizes.some((p) => !p.is_losing && p.active && (p.stock_remaining ?? 0) === 0);
  const nothingLeft = !outcomes.some((o) => isDrawable(o, c.draw_mode) && !o.isLosing);
  const poolTotal = prizes.filter((p) => p.active).reduce((sum, p) => sum + (p.stock_initial ?? 0), 0);
  const poolLeft = prizes.filter((p) => p.active).reduce((sum, p) => sum + (p.stock_remaining ?? 0), 0);
  const awardedByPrize = new Map(stats.perPrize.map((p) => [p.id, p]));

  return (
    <Shell user={user} current="/admin/campagnes">
      <main className="container">
        <p>
          <Link href="/admin/campagnes">← Campagnes</Link>
        </p>
        <h1>
          {c.name} <StateBadge state={state} />
        </h1>
        <Flash ok={ok} err={err} />

        {/* ---------- Statut ---------- */}
        <section className="panel">
          <h2>Statut et publication</h2>
          <p style={{ marginTop: 0 }}>
            Du <strong>{formatDateTime(c.starts_at)}</strong> au <strong>{formatDateTime(c.ends_at)}</strong> (heure de Paris).{" "}
            {state === "scheduled" && "La roue ouvrira automatiquement à la date de début."}
            {state === "live" && "La roue est ouverte au public."}
            {state === "paused" && "La roue est fermée au public. Les gains déjà attribués restent valables."}
            {state === "ended" && "La campagne est terminée : la roue est fermée."}
            {state === "draft" && "Brouillon : invisible du public."}
          </p>
          {missing.length > 0 && (
            <div className="missing" data-testid="missing">
              <strong>À compléter avant activation :</strong>
              <ul>
                {missing.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          {overlap && state !== "draft" && (
            <p className="flash flash-bad">Chevauchement avec « {overlap.name} » : une seule campagne peut couvrir une période donnée.</p>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <Link className="btn-admin secondary" href={`/admin/campagnes/${id}/apercu`}>
              Prévisualiser
            </Link>
            <Link className="btn-admin secondary" href={`/reglement?apercu=${id}`} target="_blank">
              Voir le règlement
            </Link>
            {(c.status === "draft" || c.status === "paused") && state !== "ended" && (
              <StatusButton id={id} op={c.status === "draft" ? "activate" : "resume"} className="btn-admin ok">
                {c.status === "draft" ? (new Date(c.starts_at) > new Date() ? "Planifier (activer)" : "Activer") : "Reprendre"}
              </StatusButton>
            )}
            {c.status === "active" && state !== "ended" && (
              <StatusButton id={id} op="pause" className="btn-admin danger">
                Mettre en pause
              </StatusButton>
            )}
            {c.status !== "draft" && stats.plays === 0 && (
              <StatusButton id={id} op="draft" className="btn-admin secondary">
                Repasser en brouillon
              </StatusButton>
            )}
          </div>
        </section>

        {/* ---------- Statistiques ---------- */}
        <section className="panel" id="stats">
          <h2>Participations et stocks</h2>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="stat"><div className="n" data-testid="stat-plays">{stats.plays}</div><div className="l">Participations</div></div>
            <div className="stat"><div className="n">{stats.wins}</div><div className="l">Lots attribués</div></div>
            <div className="stat"><div className="n">{stats.redeemed}</div><div className="l">Lots retirés</div></div>
            <div className="stat"><div className="n">{stats.expired}</div><div className="l">Gains expirés non retirés</div></div>
          </div>
          <div className="row">
            <a className="btn-admin secondary" href={`/api/admin/export/participations?campagne=${id}`}>
              Exporter les participations (CSV)
            </a>
            <a className="btn-admin secondary" href={`/api/admin/export/stocks?campagne=${id}`}>
              Exporter lots et stocks (CSV)
            </a>
          </div>
        </section>

        {/* ---------- Lots ---------- */}
        <section className="panel" id="lots">
          <h2>{pool ? "Résultats et quantités (mode réserve)" : "Lots, stocks et poids de tirage"}</h2>
          {pool ? (
            <p className="hint" style={{ marginTop: 0 }} data-testid="pool-info">
              Mode réserve : chaque résultat, « Pas gagné cette fois » compris, existe en un nombre d’exemplaires. Chaque tirage prend au
              hasard l’un des exemplaires restants, qui est retiré de la réserve : probabilité = exemplaires restants ÷ total restant. C’est
              équivalent à une liste de résultats mélangée à l’avance. Les poids ne sont pas utilisés. Réserve :{" "}
              <strong>
                {poolLeft.toLocaleString("fr-FR")} résultat(s) restant(s) sur {poolTotal.toLocaleString("fr-FR")}
              </strong>
              {c.max_plays ? ` · plafond ${c.max_plays.toLocaleString("fr-FR")} participations` : ""}. Le jeu se ferme quand la réserve
              est vide.
            </p>
          ) : (
          <p className="hint" style={{ marginTop: 0 }}>
            Probabilité = poids du résultat ÷ somme des poids des résultats encore disponibles. Un lot épuisé (stock 0) ou désactivé
            est exclu du tirage et les probabilités sont recalculées à partir des poids restants. Le résultat « Pas gagné cette fois »
            est toujours disponible : s’il ne reste plus aucun lot, c’est lui qui sort à 100 %.
          </p>
          )}
          {anyExhausted && <p className="flash flash-bad">Un ou plusieurs lots sont épuisés : ils ne sortent plus et les probabilités ont été recalculées.</p>}
          {nothingLeft && !pool && <p className="flash flash-bad">Plus aucun lot disponible : tous les tirages donnent « {prizes.find((p) => p.is_losing)?.name} ».</p>}
          {prizes.map((p) => (
            <form key={`f-${p.id}`} id={`prize-${p.id}`} action={updatePrize} />
          ))}
          <div className="table-scroll">
            <table data-testid="prizes-table">
              <thead>
                <tr>
                  <th>Résultat</th>
                  <th>Visuel</th>
                  <th>Couleur</th>
                  <th>Poids</th>
                  <th>Stock restant</th>
                  <th>Attribués / retirés</th>
                  <th>{pool ? "Proba. au lancement" : "Proba. si tout en stock"}</th>
                  <th>Proba. actuelle</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {prizes.map((p) => {
                  const f = `prize-${p.id}`;
                  const s = awardedByPrize.get(p.id);
                  const img = assetUrl(p.image_asset_id);
                  return (
                    <tr key={p.id} style={!p.active ? { opacity: 0.6 } : undefined}>
                      <td style={{ minWidth: 200 }}>
                        <input form={f} type="hidden" name="id" value={p.id} />
                        <input form={f} type="text" name="name" defaultValue={p.name} aria-label="Nom" style={{ width: "100%", minHeight: 38 }} required />
                        <input form={f} type="text" name="description" defaultValue={p.description} placeholder="Description (facultatif)" aria-label="Description" style={{ width: "100%", minHeight: 34, marginTop: 4, fontSize: ".85rem" }} />
                        {!p.is_losing && (
                          <label style={{ display: "flex", gap: 6, fontSize: ".85rem", marginTop: 4 }}>
                            <input form={f} type="checkbox" name="active" defaultChecked={p.active} /> Actif
                          </label>
                        )}
                        {p.is_losing && <span className="badge badge-muted">Résultat perdant (obligatoire)</span>}
                      </td>
                      <td style={{ minWidth: 150 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {img && <img src={img} alt="" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 8, display: "block" }} />}
                        <input form={f} type="file" name="image" accept="image/png,image/jpeg,image/webp" style={{ fontSize: ".75rem", maxWidth: 150 }} aria-label="Visuel" />
                        {img && (
                          <label style={{ fontSize: ".8rem", display: "flex", gap: 4 }}>
                            <input form={f} type="checkbox" name="remove_image" /> retirer
                          </label>
                        )}
                      </td>
                      <td>
                        <input form={f} type="color" name="color" defaultValue={p.color} aria-label="Couleur" />
                      </td>
                      <td>
                        {pool ? (
                          <>
                            <input form={f} type="hidden" name="weight" value={p.weight} />
                            <span className="hint">non utilisé</span>
                          </>
                        ) : (
                          <input form={f} type="number" name="weight" min={0} defaultValue={p.weight} style={{ width: 80, minHeight: 38 }} aria-label="Poids" />
                        )}
                      </td>
                      <td>
                        {p.is_losing && !pool ? (
                          <>
                            <input form={f} type="number" name="stock_remaining" min={0} defaultValue={p.stock_remaining ?? ""} placeholder="Illimité" style={{ width: 90, minHeight: 38 }} aria-label="Exemplaires restants" />
                            <div className="hint">vide = illimité</div>
                          </>
                        ) : (
                          <>
                            <input form={f} type="number" name="stock_remaining" min={0} defaultValue={p.stock_remaining ?? 0} style={{ width: 80, minHeight: 38 }} aria-label="Stock restant" />
                            <div className="hint">sur {p.stock_initial}</div>
                            {(p.stock_remaining ?? 0) === 0 && <span className="badge badge-bad">Épuisé</span>}
                          </>
                        )}
                      </td>
                      <td>
                        {s?.awarded ?? 0} / {p.is_losing ? "—" : s?.redeemed ?? 0}
                      </td>
                      <td>{pct(nominal.get(p.id) ?? 0)}</td>
                      <td>
                        <strong data-testid={`prob-${p.name}`}>{pct(effective.get(p.id) ?? 0)}</strong>
                      </td>
                      <td>
                        <button form={f} className="btn-admin" type="submit" style={{ minHeight: 36 }}>
                          Enregistrer
                        </button>
                        {!p.is_losing && (s?.awarded ?? 0) === 0 && (
                          <form action={deletePrize} style={{ marginTop: 6 }}>
                            <input type="hidden" name="id" value={p.id} />
                            <button className="btn-admin secondary" type="submit" style={{ minHeight: 32, fontSize: ".85rem" }}>
                              Supprimer
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: 20 }}>Ajouter un lot</h3>
          <form className="form" action={addPrize}>
            <input type="hidden" name="campaign_id" value={id} />
            <div className="two">
              <label>
                Nom du lot
                <input type="text" name="name" required placeholder="Un jus pressé" />
              </label>
              <label>
                Description (facultatif)
                <input type="text" name="description" />
              </label>
            </div>
            <div className="two">
              <label>
                Stock
                <input type="number" name="stock" min={0} defaultValue={10} required />
              </label>
              <label>
                Poids de tirage
                <input type="number" name="weight" min={0} defaultValue={10} required />
              </label>
              <label>
                Couleur sur la roue
                <input type="color" name="color" defaultValue="#FFC83D" />
              </label>
              <label>
                Visuel (facultatif)
                <input type="file" name="image" accept="image/png,image/jpeg,image/webp" />
              </label>
            </div>
            <button className="btn-admin" type="submit">
              Ajouter le lot
            </button>
          </form>
        </section>

        {/* ---------- Paramètres ---------- */}
        <section className="panel" id="parametres">
          <h2>Paramètres</h2>
          <form className="form" action={updateCampaign}>
            <input type="hidden" name="id" value={id} />
            <label>
              Nom
              <input type="text" name="name" defaultValue={c.name} required />
            </label>
            <div className="two">
              <label>
                Début (heure de Paris)
                <input type="datetime-local" name="starts_at" defaultValue={dateToParisInput(c.starts_at)} required />
              </label>
              <label>
                Fin (heure de Paris)
                <input type="datetime-local" name="ends_at" defaultValue={dateToParisInput(c.ends_at)} required />
              </label>
            </div>
            <div className="two">
              <label>
                Mode de participation
                <select name="entry_mode" defaultValue={c.entry_mode}>
                  <option value="direct">Accès direct (1 participation par navigateur)</option>
                  <option value="code">Code à usage unique remis au comptoir</option>
                </select>
                <span className="hint">
                  Accès direct : limite par jeton anonyme de navigateur, protection contre les doublons simples uniquement (pas une
                  garantie d’unicité par personne).
                </span>
              </label>
              <label>
                Validité des gains (jours)
                <input type="number" name="prize_validity_days" min={1} max={365} defaultValue={c.prize_validity_days} required />
              </label>
            </div>
            <div className="two">
              <label>
                Mode de tirage
                <select name="draw_mode" defaultValue={c.draw_mode}>
                  <option value="pool">Réserve : nombre fixe de résultats (ex. 1 000 dont 280 gagnants)</option>
                  <option value="weights">Poids : probabilités fixes, « Pas gagné » illimité</option>
                </select>
              </label>
              <label>
                Plafond de participations (facultatif)
                <input type="number" name="max_plays" min={1} defaultValue={c.max_plays ?? ""} placeholder="Aucun" />
                <span className="hint">Le jeu se ferme dès que ce nombre de tirages est atteint.</span>
              </label>
            </div>
            <label>
              Conditions de retrait affichées au gagnant
              <textarea name="redemption_conditions" defaultValue={c.redemption_conditions} />
            </label>
            <button className="btn-admin" type="submit">
              Enregistrer les paramètres
            </button>
          </form>
        </section>

        {/* ---------- Règlement ---------- */}
        <section className="panel" id="reglement">
          <h2>Règlement du jeu</h2>
          <form className="form" action={updateRules}>
            <input type="hidden" name="id" value={id} />
            <label>
              Règlement complet (texte libre)
              <span className="hint">
                S’il est rempli, ce texte est publié tel quel sur la page « Règlement du jeu ». Une ligne commençant par « Article » devient
                un titre ; des colonnes séparées par des tabulations deviennent un tableau. Variables remplacées automatiquement :{" "}
                {Object.entries(RULES_VARIABLES).map(([k, v]) => (
                  <span key={k}>
                    <code>{k}</code> ({v}){" "}
                  </span>
                ))}
                . Tout texte entre crochets, par ex. [adresse e-mail de contact], est signalé comme à compléter et bloque l’activation.
              </span>
              <textarea name="rules_text" defaultValue={c.rules_text} style={{ minHeight: 360, fontFamily: "inherit" }} data-testid="rules-text-input" />
            </label>
            <p className="hint" style={{ margin: 0 }}>
              Si le texte libre est vide, le règlement est généré à partir des champs ci-dessous (dates, mode, lots et validité ajoutés
              automatiquement).
            </p>
            <div className="two">
              <label>
                Organisateur (raison sociale)
                <input type="text" name="organizer_name" defaultValue={c.organizer_name} />
              </label>
              <label>
                Immatriculation (SIRET / RCS)
                <input type="text" name="organizer_registration" defaultValue={c.organizer_registration} />
              </label>
            </div>
            <label>
              Adresse de l’organisateur
              <input type="text" name="organizer_address" defaultValue={c.organizer_address} />
            </label>
            <label>
              Conditions de participation
              <textarea name="participation_conditions" defaultValue={c.participation_conditions} />
            </label>
            <label>
              Modalités de tirage
              <textarea name="draw_terms" defaultValue={c.draw_terms} />
            </label>
            <label>
              Modalités de retrait des lots
              <textarea name="redemption_terms" defaultValue={c.redemption_terms} />
            </label>
            <label>
              Dispositions complémentaires (facultatif)
              <textarea name="rules_extra" defaultValue={c.rules_extra} />
            </label>
            <button className="btn-admin" type="submit">
              Enregistrer le règlement
            </button>
          </form>
        </section>

        {/* ---------- Codes ---------- */}
        <section className="panel" id="codes">
          <h2>Codes de participation (mode comptoir)</h2>
          {c.entry_mode !== "code" && (
            <p className="hint">La campagne est en accès direct : les codes ne sont utilisés que si vous passez en mode « code comptoir ».</p>
          )}
          <p>
            <strong>{stats.codesTotal}</strong> code(s) générés, <strong>{stats.codesUsed}</strong> utilisé(s). Les codes se distribuent
            gratuitement au comptoir, sans achat et indépendamment de tout avis Google.
          </p>
          <form className="form row" action={generateCodes}>
            <input type="hidden" name="campaign_id" value={id} />
            <label>
              Nombre
              <input type="number" name="count" min={1} max={2000} defaultValue={50} style={{ width: 120 }} />
            </label>
            <label>
              Libellé du lot de codes
              <input type="text" name="batch" placeholder="ex. semaine 49" />
            </label>
            <button className="btn-admin" type="submit" style={{ alignSelf: "end" }}>
              Générer
            </button>
          </form>
          <div className="row" style={{ marginTop: 12 }}>
            <a className="btn-admin secondary" href={`/api/admin/export/codes?campagne=${id}`}>
              Exporter les codes (CSV)
            </a>
            <Link className="btn-admin secondary" href={`/admin/campagnes/${id}/codes`} target="_blank">
              Imprimer les codes inutilisés
            </Link>
          </div>
        </section>

        {stats.plays === 0 && (
          <section className="panel">
            <h2>Supprimer</h2>
            <form action={deleteCampaign}>
              <input type="hidden" name="id" value={id} />
              <button className="btn-admin danger" type="submit">
                Supprimer cette campagne
              </button>
            </form>
          </section>
        )}
      </main>
    </Shell>
  );
}

function StatusButton({ id, op, className, children }: { id: string; op: string; className: string; children: React.ReactNode }) {
  return (
    <form action={setCampaignStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="op" value={op} />
      <button className={className} type="submit">
        {children}
      </button>
    </form>
  );
}
