import { queryOne } from "./db";
import { normalizeRedemptionCode } from "./codes";

export type RedemptionStatus = "valid" | "redeemed" | "expired" | "unknown";

export const REDEMPTION_LABELS: Record<RedemptionStatus, string> = {
  valid: "Valide",
  redeemed: "Déjà retiré",
  expired: "Expiré",
  unknown: "Code inconnu",
};

export type RedemptionInfo = {
  status: RedemptionStatus;
  code: string;
  prizeName?: string;
  campaignName?: string;
  wonAt?: string;
  expiresAt?: string;
  redeemedAt?: string | null;
  redeemedBy?: string | null;
  redemptionConditions?: string;
};

type Row = {
  redemption_code: string;
  prize_name: string;
  campaign_name: string;
  created_at: Date;
  expires_at: Date;
  redeemed_at: Date | null;
  redeemed_by_name: string | null;
  redemption_conditions: string;
  is_expired: boolean;
};

const SELECT = `
  SELECT pl.redemption_code, pr.name AS prize_name, c.name AS campaign_name, pl.created_at, pl.expires_at,
         pl.redeemed_at, u.name AS redeemed_by_name, c.redemption_conditions, (pl.expires_at <= now()) AS is_expired
    FROM plays pl
    JOIN prizes pr ON pr.id = pl.prize_id
    JOIN campaigns c ON c.id = pl.campaign_id
    LEFT JOIN users u ON u.id = pl.redeemed_by
   WHERE pl.redemption_code = $1 AND pl.is_win`;

function toInfo(r: Row, justRedeemed = false): RedemptionInfo {
  const status: RedemptionStatus = r.redeemed_at && !justRedeemed ? "redeemed" : r.is_expired ? "expired" : "valid";
  return {
    status,
    code: r.redemption_code,
    prizeName: r.prize_name,
    campaignName: r.campaign_name,
    wonAt: new Date(r.created_at).toISOString(),
    expiresAt: new Date(r.expires_at).toISOString(),
    redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
    redeemedBy: r.redeemed_by_name,
    redemptionConditions: r.redemption_conditions,
  };
}

export async function lookupRedemption(input: string): Promise<RedemptionInfo> {
  const code = normalizeRedemptionCode(input);
  const row = await queryOne<Row>(SELECT, [code]);
  if (!row) return { status: "unknown", code };
  return toInfo(row);
}

/**
 * Confirme le retrait. Un seul UPDATE conditionnel : si deux membres de l'équipe valident
 * en même temps, PostgreSQL n'accepte que le premier ; le second reçoit « Déjà retiré ».
 */
export async function confirmRedemption(input: string, userId: string): Promise<{ ok: boolean; info: RedemptionInfo }> {
  const code = normalizeRedemptionCode(input);
  const updated = await queryOne<{ redemption_code: string }>(
    `UPDATE plays SET redeemed_at = now(), redeemed_by = $2
      WHERE redemption_code = $1 AND is_win AND redeemed_at IS NULL AND expires_at > now()
      RETURNING redemption_code`,
    [code, userId],
  );
  const info = await lookupRedemption(code);
  if (updated) return { ok: true, info: { ...info, status: "redeemed" } };
  return { ok: false, info };
}
