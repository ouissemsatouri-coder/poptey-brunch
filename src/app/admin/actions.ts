"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { query, queryOne, withTransaction } from "@/lib/db";
import { hashPassword, requireRole } from "@/lib/auth";
import { parisInputToDate } from "@/lib/time";
import { findOverlappingActive, getCampaign, getPrizes, missingForActivation, STATE_LABELS, campaignState } from "@/lib/campaigns";
import { newEntryCode } from "@/lib/codes";

const HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_IMAGE = 2 * 1024 * 1024;

function str(fd: FormData, key: string, max = 4000): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}
function int(fd: FormData, key: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(String(fd.get(key) ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function back(path: string, kind: "ok" | "err", msg: string): never {
  const [base, hash] = path.split("#");
  const sep = base.includes("?") ? "&" : "?";
  redirect(`${base}${sep}${kind}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`);
}

async function saveImage(file: FormDataEntryValue | null): Promise<string | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Format accepté : PNG, JPEG ou WebP.");
  if (file.size > MAX_IMAGE) throw new Error("Image trop lourde (2 Mo maximum).");
  const buf = Buffer.from(await file.arrayBuffer());
  const row = await queryOne<{ id: string }>("INSERT INTO assets (mime, data) VALUES ($1, $2) RETURNING id", [file.type, buf]);
  return row!.id;
}

/* ---------------- Réglages ---------------- */

export async function saveSettings(fd: FormData) {
  await requireRole("admin");
  const name = str(fd, "establishment_name", 120);
  const google = str(fd, "google_review_url", 1000);
  const primary = str(fd, "brand_primary", 7);
  const accent = str(fd, "brand_accent", 7);
  const shortUrl = str(fd, "short_url", 120);
  if (!name) back("/admin/reglages", "err", "Le nom de l’établissement est obligatoire.");
  if (google && !/^https:\/\/\S+$/i.test(google)) back("/admin/reglages", "err", "Le lien Google doit commencer par https://");
  if (!HEX.test(primary) || !HEX.test(accent)) back("/admin/reglages", "err", "Couleurs invalides (format #RRGGBB).");
  let logoId: string | null = null;
  try {
    logoId = await saveImage(fd.get("logo"));
  } catch (e) {
    back("/admin/reglages", "err", (e as Error).message);
  }
  const removeLogo = fd.get("remove_logo") === "on";
  await query(
    `UPDATE settings SET establishment_name = $1, google_review_url = $2, brand_primary = $3, brand_accent = $4, short_url = $5,
            logo_asset_id = CASE WHEN $6::uuid IS NOT NULL THEN $6::uuid WHEN $7 THEN NULL ELSE logo_asset_id END,
            updated_at = now()
      WHERE id = 1`,
    [name, google, primary, accent, shortUrl, logoId, removeLogo],
  );
  revalidatePath("/", "layout");
  back("/admin/reglages", "ok", "Réglages enregistrés.");
}

/* ---------------- Campagnes ---------------- */

function readDates(fd: FormData, path: string) {
  const starts = parisInputToDate(str(fd, "starts_at"));
  const ends = parisInputToDate(str(fd, "ends_at"));
  if (!starts || !ends) back(path, "err", "Dates invalides.");
  if (ends <= starts) back(path, "err", "La date de fin doit être postérieure à la date de début.");
  return { starts, ends };
}

export async function createCampaign(fd: FormData) {
  await requireRole("admin");
  const name = str(fd, "name", 120) || "Nouvelle campagne";
  const { starts, ends } = readDates(fd, "/admin/campagnes");
  const mode = str(fd, "entry_mode") === "code" ? "code" : "direct";
  const validity = int(fd, "prize_validity_days", 1, 365, 30);
  const id = await withTransaction(async (client) => {
    const c = await client.query<{ id: string }>(
      `INSERT INTO campaigns (name, starts_at, ends_at, entry_mode, prize_validity_days, redemption_conditions,
                              participation_conditions, draw_terms, redemption_terms)
       SELECT $1, $2, $3, $4, $5,
              'Lot à retirer au comptoir de Poptey Brunch, sur présentation de ce code, avant la date indiquée. Non échangeable, non remboursable.',
              participation_conditions, draw_terms, redemption_terms
         FROM (SELECT
                 coalesce((SELECT participation_conditions FROM campaigns ORDER BY created_at DESC LIMIT 1), '') AS participation_conditions,
                 coalesce((SELECT draw_terms FROM campaigns ORDER BY created_at DESC LIMIT 1), '') AS draw_terms,
                 coalesce((SELECT redemption_terms FROM campaigns ORDER BY created_at DESC LIMIT 1), '') AS redemption_terms) t
       RETURNING id`,
      [name, starts, ends, mode, validity],
    );
    const cid = c.rows[0].id;
    // Reprend l'organisateur de la dernière campagne pour éviter les ressaisies
    await client.query(
      `UPDATE campaigns SET organizer_name = p.organizer_name, organizer_address = p.organizer_address,
              organizer_registration = p.organizer_registration
         FROM (SELECT organizer_name, organizer_address, organizer_registration FROM campaigns
                WHERE id <> $1 ORDER BY created_at DESC LIMIT 1) p
        WHERE campaigns.id = $1`,
      [cid],
    );
    await client.query(
      `INSERT INTO prizes (campaign_id, name, is_losing, weight, color, sort_order)
       VALUES ($1, 'Pas gagné cette fois', true, 50, '#F3E9DD', 999)`,
      [cid],
    );
    return cid;
  });
  redirect(`/admin/campagnes/${id}?ok=${encodeURIComponent("Campagne créée en brouillon.")}`);
}

export async function updateCampaign(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  const path = `/admin/campagnes/${id}`;
  const name = str(fd, "name", 120);
  if (!name) back(path, "err", "Le nom est obligatoire.");
  const { starts, ends } = readDates(fd, path);
  const mode = str(fd, "entry_mode") === "code" ? "code" : "direct";
  const validity = int(fd, "prize_validity_days", 1, 365, 30);
  const current = await getCampaign(id);
  if (!current) back("/admin/campagnes", "err", "Campagne introuvable.");
  if (current.status !== "draft") {
    const overlap = await findOverlappingActive({ ...current, starts_at: starts, ends_at: ends });
    if (overlap) back(path, "err", `Ces dates chevauchent la campagne « ${overlap.name} ».`);
  }
  const drawMode = str(fd, "draw_mode") === "pool" ? "pool" : "weights";
  const maxRaw = str(fd, "max_plays", 10);
  const maxPlays = maxRaw ? int(fd, "max_plays", 1, 10_000_000, 1000) : null;
  await query(
    `UPDATE campaigns SET name = $2, starts_at = $3, ends_at = $4, entry_mode = $5, prize_validity_days = $6,
            redemption_conditions = $7, draw_mode = $8, max_plays = $9, updated_at = now() WHERE id = $1`,
    [id, name, starts, ends, mode, validity, str(fd, "redemption_conditions"), drawMode, maxPlays],
  );
  if (drawMode === "pool") {
    // En mode réserve, le résultat perdant a un nombre d'exemplaires (0 par défaut s'il était illimité)
    await query(
      "UPDATE prizes SET stock_initial = coalesce(stock_initial, 0), stock_remaining = coalesce(stock_remaining, 0) WHERE campaign_id = $1 AND is_losing",
      [id],
    );
  }
  back(path, "ok", "Paramètres enregistrés.");
}

export async function updateRules(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  await query(
    `UPDATE campaigns SET organizer_name = $2, organizer_address = $3, organizer_registration = $4,
            participation_conditions = $5, draw_terms = $6, redemption_terms = $7, rules_extra = $8, rules_text = $9,
            updated_at = now()
      WHERE id = $1`,
    [
      id,
      str(fd, "organizer_name", 200),
      str(fd, "organizer_address", 400),
      str(fd, "organizer_registration", 200),
      str(fd, "participation_conditions"),
      str(fd, "draw_terms"),
      str(fd, "redemption_terms"),
      str(fd, "rules_extra", 8000),
      str(fd, "rules_text", 60000),
    ],
  );
  back(`/admin/campagnes/${id}#reglement`, "ok", "Règlement enregistré.");
}

export async function setCampaignStatus(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  const action = str(fd, "op", 20);
  const path = `/admin/campagnes/${id}`;
  const c = await getCampaign(id);
  if (!c) back("/admin/campagnes", "err", "Campagne introuvable.");
  if (action === "activate" || action === "resume") {
    const missing = missingForActivation(c, await getPrizes(id));
    if (missing.length) back(path, "err", `Activation impossible : ${missing.length} élément(s) à compléter (voir la liste).`);
    const overlap = await findOverlappingActive(c);
    if (overlap) back(path, "err", `Une autre campagne active ou en pause couvre ces dates : « ${overlap.name} ».`);
    await query("UPDATE campaigns SET status = 'active', updated_at = now() WHERE id = $1", [id]);
    const state = campaignState({ ...c, status: "active" });
    back(path, "ok", `Campagne activée (${STATE_LABELS[state]}).`);
  }
  if (action === "pause") {
    await query("UPDATE campaigns SET status = 'paused', updated_at = now() WHERE id = $1", [id]);
    back(path, "ok", "Campagne mise en pause : la roue est fermée au public.");
  }
  if (action === "draft") {
    await query("UPDATE campaigns SET status = 'draft', updated_at = now() WHERE id = $1", [id]);
    back(path, "ok", "Campagne repassée en brouillon.");
  }
  back(path, "err", "Action inconnue.");
}

export async function deleteCampaign(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  const plays = await queryOne<{ n: string }>("SELECT count(*) AS n FROM plays WHERE campaign_id = $1", [id]);
  if (Number(plays?.n) > 0) back(`/admin/campagnes/${id}`, "err", "Impossible de supprimer une campagne qui a déjà des participations. Mettez-la en pause.");
  await query("DELETE FROM campaigns WHERE id = $1", [id]);
  back("/admin/campagnes", "ok", "Campagne supprimée.");
}

/* ---------------- Lots ---------------- */

export async function addPrize(fd: FormData) {
  await requireRole("admin");
  const campaignId = str(fd, "campaign_id", 36);
  const path = `/admin/campagnes/${campaignId}#lots`;
  const name = str(fd, "name", 80);
  if (!name) back(path, "err", "Le nom du lot est obligatoire.");
  const color = HEX.test(str(fd, "color", 7)) ? str(fd, "color", 7) : "#FFC83D";
  let imageId: string | null = null;
  try {
    imageId = await saveImage(fd.get("image"));
  } catch (e) {
    back(path, "err", (e as Error).message);
  }
  const stock = int(fd, "stock", 0, 100000, 0);
  await query(
    `INSERT INTO prizes (campaign_id, name, description, image_asset_id, stock_initial, stock_remaining, weight, color, sort_order)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7, (SELECT coalesce(max(sort_order), 0) + 1 FROM prizes WHERE campaign_id = $1 AND NOT is_losing))`,
    [campaignId, name, str(fd, "description", 300), imageId, stock, int(fd, "weight", 0, 100000, 1), color],
  );
  back(path, "ok", "Lot ajouté.");
}

export async function updatePrize(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  const prize = await queryOne<{ campaign_id: string; is_losing: boolean }>("SELECT campaign_id, is_losing FROM prizes WHERE id = $1", [id]);
  if (!prize) back("/admin/campagnes", "err", "Lot introuvable.");
  const path = `/admin/campagnes/${prize.campaign_id}#lots`;
  const name = str(fd, "name", 80);
  if (!name) back(path, "err", "Le nom est obligatoire.");
  const color = HEX.test(str(fd, "color", 7)) ? str(fd, "color", 7) : "#FFC83D";
  let imageId: string | null = null;
  try {
    imageId = await saveImage(fd.get("image"));
  } catch (e) {
    back(path, "err", (e as Error).message);
  }
  const removeImage = fd.get("remove_image") === "on";
  const weight = int(fd, "weight", 0, 100000, 1);
  const active = prize.is_losing ? true : fd.get("active") === "on";
  await query(
    `UPDATE prizes SET name = $2, description = $3, weight = $4, color = $5, active = $6,
            image_asset_id = CASE WHEN $7::uuid IS NOT NULL THEN $7::uuid WHEN $8 THEN NULL ELSE image_asset_id END
      WHERE id = $1`,
    [id, name, str(fd, "description", 300), weight, color, active, imageId, removeImage],
  );
  if (prize.is_losing) {
    // Résultat perdant : vide = illimité (mode poids) ; un nombre = exemplaires (mode réserve)
    const raw = str(fd, "stock_remaining", 10);
    if (raw === "") {
      await query("UPDATE prizes SET stock_initial = NULL, stock_remaining = NULL WHERE id = $1", [id]);
    } else {
      const stock = int(fd, "stock_remaining", 0, 10_000_000, 0);
      await query(
        `UPDATE prizes SET stock_initial = greatest(0, coalesce(stock_initial, 0) + ($2::int - coalesce(stock_remaining, 0))), stock_remaining = $2::int WHERE id = $1`,
        [id, stock],
      );
    }
  } else {
    const stock = int(fd, "stock_remaining", 0, 100000, 0);
    // Ajuste le stock initial du même écart pour garder un historique cohérent ; jamais négatif.
    await query(
      `UPDATE prizes SET stock_initial = greatest(0, stock_initial + ($2::int - stock_remaining)), stock_remaining = $2::int WHERE id = $1`,
      [id, stock],
    );
  }
  back(path, "ok", `« ${name} » enregistré.`);
}

export async function deletePrize(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "id", 36);
  const prize = await queryOne<{ campaign_id: string; is_losing: boolean }>("SELECT campaign_id, is_losing FROM prizes WHERE id = $1", [id]);
  if (!prize) back("/admin/campagnes", "err", "Lot introuvable.");
  const path = `/admin/campagnes/${prize.campaign_id}#lots`;
  if (prize.is_losing) back(path, "err", "Le résultat perdant est obligatoire : réglez plutôt son poids.");
  const used = await queryOne<{ n: string }>("SELECT count(*) AS n FROM plays WHERE prize_id = $1", [id]);
  if (Number(used?.n) > 0) back(path, "err", "Ce lot a déjà été gagné : désactivez-le plutôt que de le supprimer.");
  await query("DELETE FROM prizes WHERE id = $1", [id]);
  back(path, "ok", "Lot supprimé.");
}

/* ---------------- Codes de participation ---------------- */

export async function generateCodes(fd: FormData) {
  await requireRole("admin");
  const campaignId = str(fd, "campaign_id", 36);
  const count = int(fd, "count", 1, 2000, 50);
  const batch = str(fd, "batch", 60) || new Date().toISOString().slice(0, 10);
  let created = 0;
  while (created < count) {
    const codes = Array.from({ length: Math.min(500, count - created) }, () => newEntryCode());
    const res = await query<{ id: string }>(
      `INSERT INTO entry_codes (campaign_id, code, batch)
       SELECT $1, c, $3 FROM unnest($2::text[]) AS c
       ON CONFLICT (code) DO NOTHING RETURNING id`,
      [campaignId, codes, batch],
    );
    created += res.length;
  }
  back(`/admin/campagnes/${campaignId}#codes`, "ok", `${count} code(s) générés (lot « ${batch} »).`);
}

/* ---------------- Équipe ---------------- */

export async function createUser(fd: FormData) {
  await requireRole("admin");
  const email = str(fd, "email", 200).toLowerCase();
  const name = str(fd, "name", 100);
  const role = str(fd, "role") === "admin" ? "admin" : "staff";
  const password = String(fd.get("password") ?? "");
  if (!email || !name) back("/admin/equipe", "err", "Nom et e-mail obligatoires.");
  if (password.length < 10) back("/admin/equipe", "err", "Mot de passe : 10 caractères minimum.");
  try {
    await query("INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4)", [email, name, role, await hashPassword(password)]);
  } catch {
    back("/admin/equipe", "err", "Cet e-mail est déjà utilisé.");
  }
  back("/admin/equipe", "ok", "Compte créé.");
}

export async function updateUser(fd: FormData) {
  const me = await requireRole("admin");
  const id = str(fd, "id", 36);
  const action = str(fd, "op", 20);
  if (action === "toggle") {
    if (id === me.id) back("/admin/equipe", "err", "Vous ne pouvez pas désactiver votre propre compte.");
    await query("UPDATE users SET active = NOT active WHERE id = $1", [id]);
    await query("DELETE FROM user_sessions WHERE user_id = $1", [id]);
    back("/admin/equipe", "ok", "Compte mis à jour.");
  }
  if (action === "password") {
    const password = String(fd.get("password") ?? "");
    if (password.length < 10) back("/admin/equipe", "err", "Mot de passe : 10 caractères minimum.");
    await query("UPDATE users SET password_hash = $2 WHERE id = $1", [id, await hashPassword(password)]);
    await query("DELETE FROM user_sessions WHERE user_id = $1 AND $1 <> $2", [id, me.id]);
    back("/admin/equipe", "ok", "Mot de passe modifié.");
  }
  back("/admin/equipe", "err", "Action inconnue.");
}
