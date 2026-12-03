import { NextResponse } from "next/server";
import { apiUser } from "@/lib/apiAuth";
import { getCampaign } from "@/lib/campaigns";
import { query } from "@/lib/db";
import { csvResponse, toCsv } from "@/lib/csv";
import { formatShort } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await apiUser("admin");
  if (user instanceof NextResponse) return user;
  const { kind } = await ctx.params;
  const id = new URL(req.url).searchParams.get("campagne") ?? "";
  const c = await getCampaign(id);
  if (!c) return NextResponse.json({ message: "Campagne introuvable" }, { status: 404 });
  const slug = c.name.normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "campagne";

  if (kind === "participations") {
    const rows = await query<{
      id: string; created_at: Date; prize: string; is_win: boolean; code: string | null; redemption_code: string | null;
      expires_at: Date | null; redeemed_at: Date | null; redeemed_by: string | null;
    }>(
      `SELECT pl.id, pl.created_at, pr.name AS prize, pl.is_win, ec.code, pl.redemption_code, pl.expires_at, pl.redeemed_at, u.name AS redeemed_by
         FROM plays pl JOIN prizes pr ON pr.id = pl.prize_id
         LEFT JOIN entry_codes ec ON ec.id = pl.entry_code_id
         LEFT JOIN users u ON u.id = pl.redeemed_by
        WHERE pl.campaign_id = $1 ORDER BY pl.created_at`,
      [id],
    );
    const now = new Date();
    return csvResponse(
      `participations-${slug}.csv`,
      toCsv(
        ["Identifiant", "Date (Paris)", "Résultat", "Gagnant", "Code de participation", "Code de retrait", "Expire le (Paris)", "Statut du gain", "Retiré le (Paris)", "Retiré par"],
        rows.map((r) => [
          r.id, formatShort(r.created_at), r.prize, r.is_win ? "oui" : "non", r.code ?? "", r.redemption_code ?? "",
          formatShort(r.expires_at),
          !r.is_win ? "" : r.redeemed_at ? "Retiré" : r.expires_at && new Date(r.expires_at) <= now ? "Expiré" : "À retirer",
          formatShort(r.redeemed_at), r.redeemed_by ?? "",
        ]),
      ),
    );
  }
  if (kind === "stocks") {
    const rows = await query<{ name: string; is_losing: boolean; active: boolean; weight: number; stock_initial: number | null; stock_remaining: number | null; awarded: string; redeemed: string }>(
      `SELECT pr.name, pr.is_losing, pr.active, pr.weight, pr.stock_initial, pr.stock_remaining,
              count(pl.id) AS awarded, count(pl.redeemed_at) AS redeemed
         FROM prizes pr LEFT JOIN plays pl ON pl.prize_id = pr.id
        WHERE pr.campaign_id = $1 GROUP BY pr.id ORDER BY pr.is_losing, pr.sort_order`,
      [id],
    );
    return csvResponse(
      `lots-stocks-${slug}.csv`,
      toCsv(
        ["Résultat", "Type", "Actif", "Poids", "Stock initial", "Stock restant", "Attribués", "Retirés"],
        rows.map((r) => [r.name, r.is_losing ? "Perdant" : "Lot", r.active ? "oui" : "non", r.weight, r.stock_initial ?? "illimité", r.stock_remaining ?? "illimité", r.awarded, r.is_losing ? "" : r.redeemed]),
      ),
    );
  }
  if (kind === "codes") {
    const rows = await query<{ code: string; batch: string; created_at: Date; used_at: Date | null }>(
      "SELECT code, batch, created_at, used_at FROM entry_codes WHERE campaign_id = $1 ORDER BY created_at, code",
      [id],
    );
    return csvResponse(
      `codes-${slug}.csv`,
      toCsv(["Code", "Lot de codes", "Créé le (Paris)", "Utilisé", "Utilisé le (Paris)"], rows.map((r) => [r.code, r.batch, formatShort(r.created_at), r.used_at ? "oui" : "non", formatShort(r.used_at)])),
    );
  }
  return NextResponse.json({ message: "Export inconnu" }, { status: 404 });
}
