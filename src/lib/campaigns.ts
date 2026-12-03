import type { PoolClient } from "pg";
import { query, queryOne } from "./db";
import { formatDateTime } from "./time";
import type { Outcome } from "./draw";

export type Campaign = {
  id: string;
  name: string;
  status: "draft" | "active" | "paused";
  starts_at: Date;
  ends_at: Date;
  entry_mode: "direct" | "code";
  prize_validity_days: number;
  redemption_conditions: string;
  organizer_name: string;
  organizer_address: string;
  organizer_registration: string;
  participation_conditions: string;
  draw_terms: string;
  redemption_terms: string;
  rules_extra: string;
  created_at: Date;
};

export type Prize = {
  id: string;
  campaign_id: string;
  name: string;
  description: string;
  image_asset_id: string | null;
  is_losing: boolean;
  stock_initial: number | null;
  stock_remaining: number | null;
  weight: number;
  color: string;
  sort_order: number;
  active: boolean;
};

export type CampaignState = "draft" | "scheduled" | "live" | "paused" | "ended";

export const STATE_LABELS: Record<CampaignState, string> = {
  draft: "Brouillon",
  scheduled: "Planifiée",
  live: "En cours",
  paused: "En pause",
  ended: "Terminée",
};

export function campaignState(c: Pick<Campaign, "status" | "starts_at" | "ends_at">, now = new Date()): CampaignState {
  if (c.status === "draft") return "draft";
  if (now >= new Date(c.ends_at)) return "ended";
  if (c.status === "paused") return "paused";
  if (now < new Date(c.starts_at)) return "scheduled";
  return "live";
}

const CAMPAIGN_COLS = `id, name, status, starts_at, ends_at, entry_mode, prize_validity_days, redemption_conditions,
  organizer_name, organizer_address, organizer_registration, participation_conditions, draw_terms,
  redemption_terms, rules_extra, created_at`;

export async function getCampaign(id: string): Promise<Campaign | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return queryOne<Campaign>(`SELECT ${CAMPAIGN_COLS} FROM campaigns WHERE id = $1`, [id]);
}

export async function listCampaigns(): Promise<Campaign[]> {
  return query<Campaign>(`SELECT ${CAMPAIGN_COLS} FROM campaigns ORDER BY starts_at DESC`);
}

/**
 * Campagne à présenter au public : la campagne active dont la période contient maintenant ;
 * sinon la plus pertinente (en pause en cours de période, puis planifiée, puis terminée récemment)
 * pour afficher un message adapté.
 */
export async function getPublicCampaign(): Promise<{ campaign: Campaign | null; state: CampaignState | null }> {
  const live = await queryOne<Campaign>(
    `SELECT ${CAMPAIGN_COLS} FROM campaigns
      WHERE status = 'active' AND starts_at <= now() AND ends_at > now()
      ORDER BY starts_at DESC LIMIT 1`,
  );
  if (live) return { campaign: live, state: "live" };
  const other = await queryOne<Campaign>(
    `SELECT ${CAMPAIGN_COLS} FROM campaigns
      WHERE status IN ('active', 'paused')
      ORDER BY
        CASE WHEN starts_at <= now() AND ends_at > now() THEN 0
             WHEN starts_at > now() THEN 1 ELSE 2 END,
        CASE WHEN starts_at > now() THEN starts_at END ASC,
        ends_at DESC
      LIMIT 1`,
  );
  if (!other) return { campaign: null, state: null };
  return { campaign: other, state: campaignState(other) };
}

export async function getPrizes(campaignId: string, client?: PoolClient): Promise<Prize[]> {
  const sql = `SELECT id, campaign_id, name, description, image_asset_id, is_losing, stock_initial, stock_remaining,
                      weight, color, sort_order, active
                 FROM prizes WHERE campaign_id = $1 ORDER BY is_losing, sort_order, created_at`;
  if (client) return (await client.query<Prize>(sql, [campaignId])).rows;
  return query<Prize>(sql, [campaignId]);
}

export function toOutcome(p: Prize): Outcome {
  return {
    id: p.id,
    name: p.name,
    weight: p.weight,
    isLosing: p.is_losing,
    stockRemaining: p.stock_remaining,
    active: p.active,
  };
}

/** Segments affichés sur la roue : lots encore disponibles + résultat perdant. */
export function wheelSegments(prizes: Prize[]) {
  return prizes
    .filter((p) => p.active && (p.is_losing || (p.stock_remaining ?? 0) > 0))
    .map((p) => ({ id: p.id, name: p.name, color: p.color, isLosing: p.is_losing }));
}

/** Champs du règlement et de la campagne à compléter avant activation. */
export function missingForActivation(c: Campaign, prizes: Prize[]): string[] {
  const missing: string[] = [];
  if (!c.name.trim()) missing.push("Nom de la campagne");
  if (!c.organizer_name.trim()) missing.push("Règlement : identité de l'organisateur (raison sociale)");
  if (!c.organizer_address.trim()) missing.push("Règlement : adresse de l'organisateur");
  if (!c.organizer_registration.trim()) missing.push("Règlement : immatriculation (SIRET / RCS)");
  if (!c.participation_conditions.trim()) missing.push("Règlement : conditions de participation");
  if (!c.draw_terms.trim()) missing.push("Règlement : modalités de tirage");
  if (!c.redemption_terms.trim()) missing.push("Règlement : modalités de retrait des lots");
  if (!c.redemption_conditions.trim()) missing.push("Conditions de retrait affichées au gagnant");
  if (new Date(c.ends_at) <= new Date()) missing.push("Dates : la date de fin est déjà passée");
  const losing = prizes.find((p) => p.is_losing);
  if (!losing) missing.push("Résultat « Pas gagné cette fois » manquant");
  const realPrizes = prizes.filter((p) => !p.is_losing && p.active);
  if (realPrizes.length === 0) missing.push("Lots : au moins un lot actif");
  else if (!realPrizes.some((p) => (p.stock_remaining ?? 0) > 0 && p.weight > 0))
    missing.push("Lots : au moins un lot avec du stock et un poids > 0");
  return missing;
}

export async function findOverlappingActive(c: Campaign): Promise<Campaign | null> {
  return queryOne<Campaign>(
    `SELECT ${CAMPAIGN_COLS} FROM campaigns
      WHERE id <> $1 AND status IN ('active', 'paused') AND starts_at < $3 AND ends_at > $2
      LIMIT 1`,
    [c.id, c.starts_at, c.ends_at],
  );
}

export function closedMessage(state: CampaignState | null, c: Campaign | null): string {
  switch (state) {
    case "paused":
      return "Le jeu est momentanément en pause. Revenez un peu plus tard !";
    case "scheduled":
      return `Le jeu commence le ${formatDateTime(c!.starts_at)}.`;
    case "ended":
      return "Le jeu est terminé. Merci à toutes et à tous d'avoir participé !";
    default:
      return "Aucun jeu n'est ouvert en ce moment.";
  }
}
