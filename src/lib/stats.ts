import { query, queryOne } from "./db";

export async function campaignStats(campaignId: string) {
  const totals = await queryOne<{ plays: string; wins: string; redeemed: string; expired: string }>(
    `SELECT count(*) AS plays,
            count(*) FILTER (WHERE is_win) AS wins,
            count(*) FILTER (WHERE redeemed_at IS NOT NULL) AS redeemed,
            count(*) FILTER (WHERE is_win AND redeemed_at IS NULL AND expires_at <= now()) AS expired
       FROM plays WHERE campaign_id = $1`,
    [campaignId],
  );
  const perPrize = await query<{
    id: string;
    name: string;
    is_losing: boolean;
    stock_initial: number | null;
    stock_remaining: number | null;
    awarded: string;
    redeemed: string;
  }>(
    `SELECT pr.id, pr.name, pr.is_losing, pr.stock_initial, pr.stock_remaining,
            count(pl.id) AS awarded, count(pl.redeemed_at) AS redeemed
       FROM prizes pr LEFT JOIN plays pl ON pl.prize_id = pr.id
      WHERE pr.campaign_id = $1
      GROUP BY pr.id ORDER BY pr.is_losing, pr.sort_order, pr.created_at`,
    [campaignId],
  );
  const codes = await queryOne<{ total: string; used: string }>(
    "SELECT count(*) AS total, count(used_at) AS used FROM entry_codes WHERE campaign_id = $1",
    [campaignId],
  );
  return {
    plays: Number(totals?.plays ?? 0),
    wins: Number(totals?.wins ?? 0),
    redeemed: Number(totals?.redeemed ?? 0),
    expired: Number(totals?.expired ?? 0),
    perPrize: perPrize.map((p) => ({ ...p, awarded: Number(p.awarded), redeemed: Number(p.redeemed) })),
    codesTotal: Number(codes?.total ?? 0),
    codesUsed: Number(codes?.used ?? 0),
  };
}

/** Clics vers Google : compteur agrégé, sans lien avec les statistiques du jeu. */
export async function googleClicks() {
  const row = await queryOne<{ total: string; last7: string; today: string }>(
    `SELECT coalesce(sum(clicks), 0) AS total,
            coalesce(sum(clicks) FILTER (WHERE day > (now() AT TIME ZONE 'Europe/Paris')::date - 7), 0) AS last7,
            coalesce(sum(clicks) FILTER (WHERE day = (now() AT TIME ZONE 'Europe/Paris')::date), 0) AS today
       FROM google_clicks_daily`,
  );
  return { total: Number(row?.total ?? 0), last7: Number(row?.last7 ?? 0), today: Number(row?.today ?? 0) };
}
