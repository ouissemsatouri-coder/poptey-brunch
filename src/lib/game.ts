import type { PoolClient } from "pg";
import { query, queryOne, withTransaction } from "./db";
import { campaignState, closedMessage, COMPLETE_MESSAGE, getPrizes, isCampaignComplete, toOutcome, wheelSegments, type Campaign } from "./campaigns";
import { pickOutcome } from "./draw";
import { newRedemptionCode, normalizeEntryCode, sha256 } from "./codes";

export type PlayResult = {
  id: string;
  campaignId: string;
  prizeId: string;
  prizeName: string;
  prizeDescription: string;
  isWin: boolean;
  redemptionCode: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  redemptionConditions: string;
  createdAt: string;
};

export type PlayError =
  | "closed"
  | "code_required"
  | "code_invalid"
  | "code_used";

export class GameError extends Error {
  constructor(
    public code: PlayError,
    message: string,
  ) {
    super(message);
  }
}

type PlayRow = {
  id: string;
  campaign_id: string;
  prize_id: string;
  prize_name: string;
  prize_description: string;
  is_win: boolean;
  redemption_code: string | null;
  expires_at: Date | null;
  redeemed_at: Date | null;
  redemption_conditions: string;
  created_at: Date;
  browser_token_hash: string;
};

const PLAY_SELECT = `
  SELECT pl.id, pl.campaign_id, pl.prize_id, pr.name AS prize_name, pr.description AS prize_description,
         pl.is_win, pl.redemption_code, pl.expires_at, pl.redeemed_at, c.redemption_conditions,
         pl.created_at, pl.browser_token_hash
    FROM plays pl
    JOIN prizes pr ON pr.id = pl.prize_id
    JOIN campaigns c ON c.id = pl.campaign_id`;

function toResult(r: PlayRow): PlayResult {
  return {
    id: r.id,
    campaignId: r.campaign_id,
    prizeId: r.prize_id,
    prizeName: r.prize_name,
    prizeDescription: r.prize_description,
    isWin: r.is_win,
    redemptionCode: r.redemption_code,
    expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
    redemptionConditions: r.redemption_conditions,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

async function loadPlay(client: PoolClient, where: string, params: unknown[]): Promise<PlayRow | null> {
  const res = await client.query<PlayRow>(`${PLAY_SELECT} WHERE ${where} LIMIT 1`, params);
  return res.rows[0] ?? null;
}

export async function getPlayById(id: string): Promise<PlayResult | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = await queryOne<PlayRow>(`${PLAY_SELECT} WHERE pl.id = $1`, [id]);
  return row ? toResult(row) : null;
}

/**
 * Tirage serveur. Tout se passe dans une seule transaction :
 *  1. verrou sur le navigateur (mode direct) ou sur le code (mode comptoir) ;
 *  2. si un tirage existe déjà pour ce navigateur / ce code, il est renvoyé tel quel (reprise) ;
 *  3. verrou des lots de la campagne (FOR UPDATE), tirage pondéré crypto, décrément du stock
 *     (UPDATE … WHERE stock_remaining > 0 + contrainte CHECK >= 0) ;
 *  4. enregistrement du tirage et consommation du code.
 */
export async function playWheel(opts: { browserToken: string; code?: string | null; now?: Date }): Promise<{
  play: PlayResult;
  resumed: boolean;
}> {
  const tokenHash = sha256(opts.browserToken);
  return withTransaction(async (client) => {
    const cRes = await client.query<Campaign>(
      `SELECT * FROM campaigns
        WHERE status = 'active' AND starts_at <= now() AND ends_at > now()
        ORDER BY starts_at DESC LIMIT 1 FOR SHARE`,
    );
    const campaign = cRes.rows[0];
    if (!campaign || campaignState(campaign) !== "live") {
      throw new GameError("closed", closedMessage(null, null));
    }

    let entryCodeId: string | null = null;
    if (campaign.entry_mode === "direct") {
      // Sérialise les requêtes simultanées d'un même navigateur
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${campaign.id}:${tokenHash}`]);
      const existing = await loadPlay(client, "pl.campaign_id = $1 AND pl.browser_token_hash = $2 AND pl.entry_code_id IS NULL", [
        campaign.id,
        tokenHash,
      ]);
      if (existing) return { play: toResult(existing), resumed: true };
    } else {
      const code = normalizeEntryCode(opts.code ?? "");
      if (!code) throw new GameError("code_required", "Saisissez votre code de participation.");
      const codeRes = await client.query<{ id: string; used_at: Date | null }>(
        "SELECT id, used_at FROM entry_codes WHERE code = $1 AND campaign_id = $2 FOR UPDATE",
        [code, campaign.id],
      );
      const entry = codeRes.rows[0];
      if (!entry) throw new GameError("code_invalid", "Ce code de participation n'est pas valable.");
      if (entry.used_at) {
        const existing = await loadPlay(client, "pl.entry_code_id = $1", [entry.id]);
        if (existing && existing.browser_token_hash === tokenHash) return { play: toResult(existing), resumed: true };
        throw new GameError("code_used", "Ce code de participation a déjà été utilisé.");
      }
      entryCodeId = entry.id;
    }

    // Verrouille les lots : sérialise les tirages concurrents et protège le stock
    await client.query("SELECT id FROM prizes WHERE campaign_id = $1 ORDER BY id FOR UPDATE", [campaign.id]);
    // Fin anticipée : plafond de participations atteint ou réserve de résultats épuisée
    if (await isCampaignComplete(campaign, client)) throw new GameError("closed", COMPLETE_MESSAGE);
    const prizes = await getPrizes(campaign.id, client);
    const outcome = pickOutcome(prizes.map(toOutcome), undefined, campaign.draw_mode);

    let isWin = !outcome.isLosing;
    let prizeId = outcome.id;
    // Décrémente le résultat tiré : les lots, et aussi le résultat perdant en mode réserve.
    if (isWin || campaign.draw_mode === "pool") {
      const dec = await client.query(
        "UPDATE prizes SET stock_remaining = stock_remaining - 1 WHERE id = $1 AND stock_remaining > 0 RETURNING id",
        [outcome.id],
      );
      if (dec.rowCount !== 1) {
        if (campaign.draw_mode === "pool") throw new Error("Réserve incohérente : résultat sans exemplaire");
        // Ne devrait pas arriver (lignes verrouillées) : repli sur le résultat perdant
        isWin = false;
        prizeId = prizes.find((p) => p.is_losing)!.id;
      }
    }

    let playId: string | null = null;
    for (let attempt = 0; attempt < 5 && !playId; attempt++) {
      const redemptionCode = isWin ? newRedemptionCode() : null;
      await client.query("SAVEPOINT ins");
      try {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO plays (campaign_id, prize_id, is_win, browser_token_hash, entry_code_id, redemption_code, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $3 THEN now() + make_interval(days => $7::int) END)
           RETURNING id`,
          [campaign.id, prizeId, isWin, tokenHash, entryCodeId, redemptionCode, campaign.prize_validity_days],
        );
        playId = ins.rows[0].id;
        await client.query("RELEASE SAVEPOINT ins");
      } catch (err: unknown) {
        await client.query("ROLLBACK TO SAVEPOINT ins");
        const e = err as { code?: string; constraint?: string };
        if (e.code === "23505" && e.constraint === "plays_redemption_code_key") continue; // collision, nouveau code
        throw err;
      }
    }
    if (!playId) throw new Error("Impossible de générer un code de retrait unique");

    if (entryCodeId) {
      await client.query("UPDATE entry_codes SET used_at = now() WHERE id = $1", [entryCodeId]);
    }
    const row = await loadPlay(client, "pl.id = $1", [playId]);
    return { play: toResult(row!), resumed: false };
  });
}

/** État du jeu pour un navigateur : campagne, segments de la roue, dernier tirage, gains à retirer. */
export async function getGameStatus(browserToken: string | null) {
  const { getPublicCampaign } = await import("./campaigns");
  const { campaign, state } = await getPublicCampaign();
  const tokenHash = browserToken ? sha256(browserToken) : null;

  let segments: ReturnType<typeof wheelSegments> = [];
  let lastPlay: PlayResult | null = null;
  let complete = false;
  if (campaign) {
    segments = wheelSegments(await getPrizes(campaign.id), campaign.draw_mode);
    complete = state === "live" && (await isCampaignComplete(campaign));
    if (tokenHash) {
      const row = await queryOne<PlayRow>(
        `${PLAY_SELECT} WHERE pl.campaign_id = $1 AND pl.browser_token_hash = $2 ORDER BY pl.created_at DESC LIMIT 1`,
        [campaign.id, tokenHash],
      );
      lastPlay = row ? toResult(row) : null;
    }
  }
  const pendingWins = tokenHash
    ? (
        await query<PlayRow>(
          `${PLAY_SELECT} WHERE pl.browser_token_hash = $1 AND pl.is_win AND pl.redeemed_at IS NULL AND pl.expires_at > now()
            ORDER BY pl.created_at DESC LIMIT 10`,
          [tokenHash],
        )
      ).map(toResult)
    : [];

  return {
    open: state === "live" && !complete,
    message: complete ? COMPLETE_MESSAGE : state === "live" ? null : closedMessage(state, campaign),
    campaign: campaign
      ? { id: campaign.id, name: campaign.name, entryMode: campaign.entry_mode, endsAt: new Date(campaign.ends_at).toISOString() }
      : null,
    segments,
    lastPlay,
    pendingWins,
  };
}

export type GameStatus = Awaited<ReturnType<typeof getGameStatus>>;
