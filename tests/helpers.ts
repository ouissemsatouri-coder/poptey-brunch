import { query, queryOne } from "@/lib/db";

export async function resetData() {
  await query("TRUNCATE plays, entry_codes, prizes, campaigns, user_sessions, users, google_clicks_daily RESTART IDENTITY CASCADE");
}

type PrizeSpec = { name: string; stock: number; weight: number };

export async function makeCampaign(opts: {
  status?: "draft" | "active" | "paused";
  mode?: "direct" | "code";
  startOffsetH?: number;
  endOffsetH?: number;
  validityDays?: number;
  prizes?: PrizeSpec[];
  losingWeight?: number;
  drawMode?: "weights" | "pool";
  losingStock?: number | null;
  maxPlays?: number | null;
} = {}) {
  const c = await queryOne<{ id: string }>(
    `INSERT INTO campaigns (name, status, starts_at, ends_at, entry_mode, prize_validity_days, draw_mode, max_plays)
     VALUES ('Test', $1, now() + make_interval(hours => $2::int), now() + make_interval(hours => $3::int), $4, $5, $6, $7) RETURNING id`,
    [opts.status ?? "active", opts.startOffsetH ?? -1, opts.endOffsetH ?? 24, opts.mode ?? "direct", opts.validityDays ?? 30, opts.drawMode ?? "weights", opts.maxPlays ?? null],
  );
  const ids: Record<string, string> = {};
  for (const p of opts.prizes ?? [{ name: "Café", stock: 10, weight: 10 }]) {
    const r = await queryOne<{ id: string }>(
      "INSERT INTO prizes (campaign_id, name, stock_initial, stock_remaining, weight) VALUES ($1, $2, $3, $3, $4) RETURNING id",
      [c!.id, p.name, p.stock, p.weight],
    );
    ids[p.name] = r!.id;
  }
  const l = await queryOne<{ id: string }>(
    "INSERT INTO prizes (campaign_id, name, is_losing, weight, stock_initial, stock_remaining) VALUES ($1, 'Pas gagné cette fois', true, $2, $3, $3) RETURNING id",
    [c!.id, opts.losingWeight ?? 10, opts.losingStock ?? null],
  );
  ids["perdu"] = l!.id;
  return { id: c!.id, prizeIds: ids };
}

export async function makeUser(role: "admin" | "staff" = "staff") {
  const u = await queryOne<{ id: string }>(
    "INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, 'x') RETURNING id",
    [`${role}-${Math.random()}@test.local`, `User ${role}`, role],
  );
  return u!.id;
}
