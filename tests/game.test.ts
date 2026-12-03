import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getPool, query, queryOne } from "@/lib/db";
import { effectiveProbabilities, pickOutcome, type Outcome } from "@/lib/draw";
import { GameError, playWheel } from "@/lib/game";
import { confirmRedemption, lookupRedemption } from "@/lib/redeem";
import { normalizeEntryCode, normalizeRedemptionCode } from "@/lib/codes";
import { parisInputToDate, dateToParisInput } from "@/lib/time";
import { makeCampaign, makeUser, resetData } from "./helpers";

afterAll(async () => {
  await getPool().end();
});

beforeEach(async () => {
  await resetData();
});

const tok = () => `tok_${Math.random().toString(36).slice(2)}_${Date.now()}`;

describe("tirage pondéré (logique pure)", () => {
  const base: Outcome[] = [
    { id: "a", name: "A", weight: 30, isLosing: false, stockRemaining: 5, active: true },
    { id: "b", name: "B", weight: 10, isLosing: false, stockRemaining: 0, active: true },
    { id: "l", name: "Perdu", weight: 60, isLosing: true, stockRemaining: null, active: true },
  ];

  it("exclut les lots épuisés et recalcule les probabilités sur les poids restants", () => {
    const p = effectiveProbabilities(base);
    expect(p.get("b")).toBe(0);
    expect(p.get("a")).toBeCloseTo(30 / 90);
    expect(p.get("l")).toBeCloseTo(60 / 90);
  });

  it("parcourt les poids de façon déterministe avec un aléa donné", () => {
    expect(pickOutcome(base, () => 0).id).toBe("a");
    expect(pickOutcome(base, () => 29).id).toBe("a");
    expect(pickOutcome(base, () => 30).id).toBe("l");
    expect(pickOutcome(base, () => 89).id).toBe("l");
  });

  it("retombe sur le résultat perdant quand plus rien n'est tirable (même avec un poids 0)", () => {
    const empty = base.map((o) => (o.isLosing ? { ...o, weight: 0 } : { ...o, stockRemaining: 0 }));
    expect(pickOutcome(empty).id).toBe("l");
    expect(effectiveProbabilities(empty).get("l")).toBe(1);
  });

  it("respecte approximativement les poids sur 20 000 tirages crypto", () => {
    const counts: Record<string, number> = { a: 0, l: 0 };
    for (let i = 0; i < 20000; i++) counts[pickOutcome(base).id]++;
    expect(counts.a / 20000).toBeGreaterThan(0.3);
    expect(counts.a / 20000).toBeLessThan(0.37);
  });
});

describe("tirage serveur", () => {
  it("tirage gagnant : code de retrait, expiration, stock décrémenté", async () => {
    const c = await makeCampaign({ prizes: [{ name: "Café", stock: 3, weight: 1 }], losingWeight: 0, validityDays: 7 });
    const { play, resumed } = await playWheel({ browserToken: tok() });
    expect(resumed).toBe(false);
    expect(play.isWin).toBe(true);
    expect(play.prizeName).toBe("Café");
    expect(play.redemptionCode).toMatch(/^POP-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const days = (new Date(play.expiresAt!).getTime() - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    const s = await queryOne<{ stock_remaining: number }>("SELECT stock_remaining FROM prizes WHERE id = $1", [c.prizeIds["Café"]]);
    expect(s!.stock_remaining).toBe(2);
  });

  it("tirage perdant : pas de code, stock inchangé", async () => {
    const c = await makeCampaign({ prizes: [{ name: "Café", stock: 3, weight: 0 }], losingWeight: 5 });
    const { play } = await playWheel({ browserToken: tok() });
    expect(play.isWin).toBe(false);
    expect(play.redemptionCode).toBeNull();
    expect(play.prizeName).toBe("Pas gagné cette fois");
    const s = await queryOne<{ stock_remaining: number }>("SELECT stock_remaining FROM prizes WHERE id = $1", [c.prizeIds["Café"]]);
    expect(s!.stock_remaining).toBe(3);
  });

  it("mode direct : rafraîchissement / reprise après coupure renvoient le même résultat", async () => {
    await makeCampaign();
    const t = tok();
    const first = await playWheel({ browserToken: t });
    const again = await playWheel({ browserToken: t });
    expect(again.resumed).toBe(true);
    expect(again.play.id).toBe(first.play.id);
    expect(again.play.redemptionCode).toBe(first.play.redemptionCode);
    const n = await queryOne<{ n: string }>("SELECT count(*) AS n FROM plays");
    expect(Number(n!.n)).toBe(1);
  });

  it("mode direct : 25 requêtes simultanées du même navigateur (double clic) = 1 seul tirage", async () => {
    await makeCampaign({ prizes: [{ name: "Café", stock: 100, weight: 1 }] });
    const t = tok();
    const results = await Promise.all(Array.from({ length: 25 }, () => playWheel({ browserToken: t })));
    const ids = new Set(results.map((r) => r.play.id));
    expect(ids.size).toBe(1);
    expect(results.filter((r) => !r.resumed).length).toBe(1);
    const n = await queryOne<{ n: string }>("SELECT count(*) AS n FROM plays");
    expect(Number(n!.n)).toBe(1);
  });

  it("dernier lot disponible : 30 joueurs simultanés, un seul le gagne, stock jamais négatif", async () => {
    const c = await makeCampaign({ prizes: [{ name: "Brioche", stock: 1, weight: 1000 }], losingWeight: 1 });
    const results = await Promise.all(Array.from({ length: 30 }, () => playWheel({ browserToken: tok() })));
    const winners = results.filter((r) => r.play.isWin);
    expect(winners.length).toBe(1);
    const s = await queryOne<{ stock_remaining: number }>("SELECT stock_remaining FROM prizes WHERE id = $1", [c.prizeIds["Brioche"]]);
    expect(s!.stock_remaining).toBe(0);
    // Le lot épuisé ne sort plus
    const after = await playWheel({ browserToken: tok() });
    expect(after.play.isWin).toBe(false);
  });

  it("la base refuse un stock négatif", async () => {
    const c = await makeCampaign({ prizes: [{ name: "Café", stock: 0, weight: 1 }] });
    await expect(query("UPDATE prizes SET stock_remaining = stock_remaining - 1 WHERE id = $1", [c.prizeIds["Café"]])).rejects.toThrow();
  });

  it("aucun lot restant et poids perdant à 0 : résultat perdant valide", async () => {
    await makeCampaign({ prizes: [{ name: "Café", stock: 0, weight: 10 }], losingWeight: 0 });
    const { play } = await playWheel({ browserToken: tok() });
    expect(play.isWin).toBe(false);
  });

  it("campagne en pause, expirée, planifiée ou brouillon : jeu fermé", async () => {
    for (const opts of [
      { status: "paused" as const },
      { startOffsetH: -48, endOffsetH: -1 },
      { startOffsetH: 2, endOffsetH: 48 },
      { status: "draft" as const },
    ]) {
      await resetData();
      await makeCampaign(opts);
      await expect(playWheel({ browserToken: tok() })).rejects.toMatchObject({ code: "closed" });
    }
  });
});

describe("mode code comptoir", () => {
  async function withCode() {
    const c = await makeCampaign({ mode: "code", prizes: [{ name: "Cookie", stock: 5, weight: 1 }], losingWeight: 0 });
    await query("INSERT INTO entry_codes (campaign_id, code) VALUES ($1, 'ABCD-EFGH')", [c.id]);
    return c;
  }

  it("exige un code valable", async () => {
    await withCode();
    await expect(playWheel({ browserToken: tok() })).rejects.toMatchObject({ code: "code_required" });
    await expect(playWheel({ browserToken: tok(), code: "ZZZZ-ZZZZ" })).rejects.toMatchObject({ code: "code_invalid" });
  });

  it("consomme le code dans la même transaction et refuse sa réutilisation par un autre navigateur", async () => {
    await withCode();
    const t = tok();
    const first = await playWheel({ browserToken: t, code: "abcd efgh" });
    expect(first.play.isWin).toBe(true);
    const used = await queryOne<{ used_at: Date | null }>("SELECT used_at FROM entry_codes WHERE code = 'ABCD-EFGH'");
    expect(used!.used_at).not.toBeNull();
    // Reprise par le même navigateur
    const again = await playWheel({ browserToken: t, code: "ABCD-EFGH" });
    expect(again.resumed).toBe(true);
    expect(again.play.id).toBe(first.play.id);
    // Réutilisation par quelqu'un d'autre
    await expect(playWheel({ browserToken: tok(), code: "ABCD-EFGH" })).rejects.toMatchObject({ code: "code_used" });
  });

  it("un même code envoyé simultanément par 10 navigateurs ne donne qu'un tirage", async () => {
    await withCode();
    const settled = await Promise.allSettled(Array.from({ length: 10 }, () => playWheel({ browserToken: tok(), code: "ABCD-EFGH" })));
    expect(settled.filter((s) => s.status === "fulfilled").length).toBe(1);
    for (const s of settled) if (s.status === "rejected") expect((s.reason as GameError).code).toBe("code_used");
    const n = await queryOne<{ n: string; stock: number }>(
      "SELECT (SELECT count(*) FROM plays) AS n, (SELECT stock_remaining FROM prizes WHERE name = 'Cookie') AS stock",
    );
    expect(Number(n!.n)).toBe(1);
    expect(n!.stock).toBe(4);
  });
});

describe("retrait des gains", () => {
  it("valide, puis déjà retiré", async () => {
    await makeCampaign({ prizes: [{ name: "Café", stock: 2, weight: 1 }], losingWeight: 0 });
    const staff = await makeUser("staff");
    const { play } = await playWheel({ browserToken: tok() });
    expect((await lookupRedemption(play.redemptionCode!)).status).toBe("valid");
    const r1 = await confirmRedemption(play.redemptionCode!.toLowerCase(), staff);
    expect(r1.ok).toBe(true);
    const r2 = await confirmRedemption(play.redemptionCode!, staff);
    expect(r2.ok).toBe(false);
    expect(r2.info.status).toBe("redeemed");
  });

  it("double validation simultanée par deux membres de l'équipe : une seule réussit", async () => {
    await makeCampaign({ prizes: [{ name: "Café", stock: 2, weight: 1 }], losingWeight: 0 });
    const a = await makeUser("staff");
    const b = await makeUser("admin");
    const { play } = await playWheel({ browserToken: tok() });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => confirmRedemption(play.redemptionCode!, i % 2 ? a : b)),
    );
    expect(results.filter((r) => r.ok).length).toBe(1);
  });

  it("gain expiré et code inconnu", async () => {
    await makeCampaign({ prizes: [{ name: "Café", stock: 2, weight: 1 }], losingWeight: 0 });
    const staff = await makeUser();
    const { play } = await playWheel({ browserToken: tok() });
    await query("UPDATE plays SET expires_at = now() - interval '1 minute' WHERE id = $1", [play.id]);
    expect((await lookupRedemption(play.redemptionCode!)).status).toBe("expired");
    const r = await confirmRedemption(play.redemptionCode!, staff);
    expect(r.ok).toBe(false);
    expect(r.info.status).toBe("expired");
    expect((await lookupRedemption("POP-ZZZZ-ZZZZ")).status).toBe("unknown");
    expect((await lookupRedemption("n'importe quoi")).status).toBe("unknown");
  });

  it("le QR code (URL) est accepté par la saisie", () => {
    expect(normalizeRedemptionCode("https://poptey.example/personnel?code=POP-AB2C-DE3F")).toBe("POP-AB2C-DE3F");
    expect(normalizeRedemptionCode(" pop ab2c de3f ")).toBe("POP-AB2C-DE3F");
    expect(normalizeEntryCode("abcd efgh")).toBe("ABCD-EFGH");
  });
});

describe("fuseau Europe/Paris", () => {
  it("convertit l'heure d'hiver et d'été", () => {
    expect(parisInputToDate("2026-12-24T10:00")!.toISOString()).toBe("2026-12-24T09:00:00.000Z");
    expect(parisInputToDate("2026-07-14T10:00")!.toISOString()).toBe("2026-07-14T08:00:00.000Z");
    expect(dateToParisInput(new Date("2026-07-14T08:00:00Z"))).toBe("2026-07-14T10:00");
  });
});

describe("mode réserve (nombre fixe de résultats)", () => {
  it("les probabilités suivent les exemplaires restants, perdants compris", () => {
    const outcomes: Outcome[] = [
      { id: "a", name: "A", weight: 1, isLosing: false, stockRemaining: 28, active: true },
      { id: "l", name: "Perdu", weight: 999, isLosing: true, stockRemaining: 72, active: true },
    ];
    const p = effectiveProbabilities(outcomes, "pool");
    expect(p.get("a")).toBeCloseTo(0.28);
    expect(p.get("l")).toBeCloseTo(0.72);
  });

  it("distribue exactement la réserve puis ferme le jeu (sans remise)", async () => {
    const c = await makeCampaign({
      drawMode: "pool",
      prizes: [
        { name: "Boisson", stock: 3, weight: 0 },
        { name: "Cookie", stock: 2, weight: 0 },
      ],
      losingStock: 5,
      losingWeight: 0,
    });
    const results = await Promise.all(Array.from({ length: 10 }, () => playWheel({ browserToken: tok() })));
    const counts: Record<string, number> = {};
    for (const r of results) counts[r.play.prizeName] = (counts[r.play.prizeName] ?? 0) + 1;
    expect(counts).toEqual({ Boisson: 3, Cookie: 2, "Pas gagné cette fois": 5 });
    const left = await queryOne<{ n: string }>("SELECT sum(stock_remaining) AS n FROM prizes WHERE campaign_id = $1", [c.id]);
    expect(Number(left!.n)).toBe(0);
    await expect(playWheel({ browserToken: tok() })).rejects.toMatchObject({ code: "closed" });
  });

  it("le plafond de participations ferme le jeu, mais un joueur retrouve son résultat", async () => {
    await makeCampaign({ drawMode: "pool", prizes: [{ name: "Boisson", stock: 50, weight: 0 }], losingStock: 50, maxPlays: 2 });
    const t = tok();
    const first = await playWheel({ browserToken: t });
    await playWheel({ browserToken: tok() });
    await expect(playWheel({ browserToken: tok() })).rejects.toMatchObject({ code: "closed" });
    const again = await playWheel({ browserToken: t });
    expect(again.resumed).toBe(true);
    expect(again.play.id).toBe(first.play.id);
  });
});
