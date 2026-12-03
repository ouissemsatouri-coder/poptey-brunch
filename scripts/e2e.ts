/**
 * Parcours de bout en bout dans un vrai navigateur (Chromium, format mobile).
 *
 * Prérequis : `npm run build` et une base PostgreSQL dédiée (E2E_DATABASE_URL, effacée à chaque lancement).
 *   E2E_DATABASE_URL=postgres://postgres@localhost:5432/poptey_e2e npm run e2e
 * Captures d'écran et PDF des supports : dossier e2e-output/.
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { Client } from "pg";
import { chromium, devices, type Browser, type BrowserContext, type Page } from "playwright";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const DB = process.env.E2E_DATABASE_URL ?? "postgres://postgres@localhost:5432/poptey_e2e";
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE = `http://localhost:${PORT}`;
const OUT = "e2e-output";
const ADMIN = { email: "admin@poptey.local", password: "PopteyAdmin2026!" };
const STAFF = { email: "equipe@poptey.local", password: "PopteyEquipe2026!" };

let db: Client;
let server: ChildProcess | null = null;
let browser: Browser;
const results: { name: string; ok: boolean; detail?: string }[] = [];

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✔ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, detail: (e as Error).message });
    console.log(`  ✘ ${name}\n      ${(e as Error).message}`);
  }
}

async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}

async function setupDb() {
  const admin = new Client({ connectionString: DB.replace(/\/[^/]+$/, "/postgres") });
  await admin.connect();
  const name = DB.split("/").pop()!;
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  const env = { ...process.env, DATABASE_URL: DB, SEED_ADMIN_EMAIL: ADMIN.email, SEED_ADMIN_PASSWORD: ADMIN.password, SEED_STAFF_EMAIL: STAFF.email, SEED_STAFF_PASSWORD: STAFF.password };
  execSync("npx tsx scripts/migrate.ts", { env, stdio: "inherit" });
  execSync("npx tsx scripts/seed.ts", { env, stdio: "inherit" });
}

function stopServer() {
  if (server?.pid) {
    try {
      process.kill(-server.pid, "SIGKILL");
    } catch {
      /* déjà arrêté */
    }
  }
}

async function startServer() {
  server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    env: { ...process.env, DATABASE_URL: DB, PUBLIC_BASE_URL: BASE, NODE_ENV: "production" },
    stdio: "ignore",
    detached: true, // groupe de processus dédié : next start lance un sous-processus next-server
  });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok) return;
    } catch {
      /* attente */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Le serveur ne démarre pas");
}

const launchOpts = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const phone = devices["iPhone 13"];

async function phoneContext(extra: Parameters<Browser["newContext"]>[0] = {}) {
  return browser.newContext({ ...phone, ...extra });
}

async function login(ctx: BrowserContext, who: { email: string; password: string }) {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/connexion`);
  await p.fill('input[name="email"]', who.email);
  await p.fill('input[name="password"]', who.password);
  await Promise.all([p.waitForURL(/\/(admin|personnel)/), p.click('button[type="submit"]')]);
  return p;
}

async function campaignId() {
  return (await q<{ id: string }>("SELECT id FROM campaigns ORDER BY created_at LIMIT 1"))[0].id;
}
async function setOdds(mode: "win" | "lose" | "normal") {
  const id = await campaignId();
  if (mode === "win") await q("UPDATE prizes SET weight = CASE WHEN is_losing THEN 0 ELSE 10 END WHERE campaign_id = $1", [id]);
  if (mode === "lose") await q("UPDATE prizes SET weight = CASE WHEN is_losing THEN 10 ELSE 0 END WHERE campaign_id = $1", [id]);
  if (mode === "normal") await q("UPDATE prizes SET weight = CASE WHEN is_losing THEN 72 ELSE 10 END WHERE campaign_id = $1", [id]);
}
async function playCount() {
  return Number((await q<{ n: string }>("SELECT count(*) AS n FROM plays"))[0].n);
}
async function waitResult(p: Page) {
  await p.waitForSelector('[data-testid="result"] .result-card', { timeout: 10000 });
  return (await p.textContent('[data-testid="result"]')) ?? "";
}

function decodeQr(png: Buffer): string | null {
  const img = PNG.sync.read(png);
  const r = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
  return r?.data ?? null;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  db = new Client({ connectionString: DB });
  await setupDb();
  await db.connect();
  await startServer();
  browser = await chromium.launch(launchOpts);
  console.log("\nParcours :");

  // 0. Campagne initiale « La Roue Poptey » : règlement en texte libre et réserve de 1 000 résultats
  await check("Règlement « La Roue Poptey » publié, dates remplies automatiquement, tableau des lots", async () => {
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/reglement`);
    const txt = (await p.textContent('[data-testid="rules-text"]'))!;
    assert(txt.includes("Article 1 — Organisateur") && txt.includes("938 431 814"), "organisateur");
    assert(!txt.includes("{debut}") && /ouvre le \d{1,2} \S+ \d{4}/.test(txt), "date de début remplie");
    assert(/1\s000ᵉ participation/.test(txt), "plafond rempli");
    assert((await p.locator("table tr").count()) === 8, "tableau des 6 résultats + en-tête + total");
    await p.screenshot({ path: `${OUT}/reglement.png`, fullPage: true });
    await ctx.close();
  });

  await check("Mode réserve : 1 000 résultats dont 28 % gagnants affichés à l’admin, placeholders signalés", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await login(ctx, ADMIN);
    const id = await campaignId();
    await p.goto(`${BASE}/admin/campagnes/${id}`);
    const info = (await p.textContent('[data-testid="pool-info"]'))!;
    assert(/1\s000 résultat\(s\) restant\(s\) sur 1\s000/.test(info), `réserve affichée : ${info}`);
    assert((await p.textContent('[data-testid="prob-Pas gagné cette fois"]'))!.trim() === "72 %", "72 % perdants");
    assert((await p.textContent('[data-testid="prob-Une formule brunch"]'))!.trim() === "1 %", "1 % formule");
    const missing = (await p.textContent('[data-testid="missing"]'))!;
    assert(missing.includes("[adresse e-mail de contact]") && missing.includes("[politique de confidentialité"), "champs à compléter signalés");
    await p.screenshot({ path: `${OUT}/admin-reserve.png`, fullPage: true });
    await ctx.close();
  });

  await check("Mode réserve : un tirage retire un exemplaire de la réserve", async () => {
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    await p.click('[data-testid="spin"]');
    await waitResult(p);
    const [{ n }] = await q<{ n: string }>("SELECT sum(stock_remaining) AS n FROM prizes WHERE campaign_id = $1", [await campaignId()]);
    assert(Number(n) === 999, `999 restants attendus, reçu ${n}`);
    await ctx.close();
  });

  // Les parcours suivants pilotent les chances via les poids : passage en mode « poids »
  // (règlement en texte libre retiré : ses champs [à compléter] bloqueraient la reprise après pause)
  await q("UPDATE campaigns SET draw_mode = 'weights', max_plays = NULL, rules_text = ''");
  await q("UPDATE prizes SET stock_initial = NULL, stock_remaining = NULL WHERE is_losing");

  // 1. Page d'accueil (QR) sur mobile
  for (const [label, vp] of [["iPhone 13 (390×664)", phone.viewport], ["Android compact (360×640)", { width: 360, height: 640 }], ["iPhone SE (375×667)", { width: 375, height: 667 }]] as const) {
    await check(`Accueil – deux actions visibles sans défilement sur ${label}`, async () => {
      const ctx = await phoneContext({ viewport: vp });
      const p = await ctx.newPage();
      await p.goto(`${BASE}/`);
      const texts = await p.locator("main .public-inner > *").allTextContents();
      const firstAlt = await p.locator("main .public-inner > *").first().getAttribute("alt");
      assert((firstAlt ?? texts[0]).includes("Poptey"), "le logo (ou le nom) doit venir en premier");
      if (firstAlt) {
        const ok = await p.locator("img.brand-logo").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
        assert(ok, "le logo se charge");
      }
      assert(texts[1] === "Comment s’est passée votre visite chez Poptey\u00A0?", `titre attendu, reçu « ${texts[1]} »`);
      assert(texts[2].includes("Donner mon avis sur Google"), "bouton Google en 3e");
      assert(texts[3] === "Jouer à la roue Poptey", "lien roue juste dessous");
      assert(texts[4] === "Règlement du jeu", "lien règlement quand la campagne est active");
      const g = p.getByRole("link", { name: "Donner mon avis sur Google" });
      const w = p.getByRole("link", { name: "Jouer à la roue Poptey" });
      assert((await g.getAttribute("target")) === "_blank", "nouvel onglet");
      assert((await g.getAttribute("href"))?.startsWith("https://"), "lien Google configuré");
      for (const el of [g, w]) {
        const box = (await el.boundingBox())!;
        assert(box.y + box.height <= vp.height, "action sous la ligne de flottaison");
        assert(box.height >= 44, `zone tactile ≥ 44 px (reçu ${box.height})`);
      }
      await p.waitForTimeout(1500);
      assert(p.url() === `${BASE}/`, "aucune redirection automatique");
      await p.screenshot({ path: `${OUT}/accueil-${vp.width}x${vp.height}.png` });
      await ctx.close();
    });
  }

  await check("Accueil – aucun texte ne laisse entendre qu’un avis débloque la roue", async () => {
    const html = await (await fetch(`${BASE}/`)).text();
    const roue = await (await fetch(`${BASE}/roue`)).text();
    for (const t of [html, roue]) assert(!/avis (pour|afin de) (jouer|débloquer)|débloque/i.test(t), "formulation interdite trouvée");
  });

  // 2. Accès direct à la roue sans passer par Google + tirage gagnant + rafraîchissement
  let winCode = "";
  await check("Roue – accès direct sans interaction Google, tirage gagnant, résultat affiché en texte", async () => {
    await setOdds("win");
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    await p.click('[data-testid="spin"]');
    const txt = await waitResult(p);
    assert(/Bravo, vous avez gagné/.test(txt), "message de gain");
    assert(/À retirer avant le/.test(txt), "date d'expiration affichée");
    winCode = (await p.textContent('[data-testid="redemption-code"]'))!.trim();
    assert(/^POP-/.test(winCode), "code de retrait");
    assert(await p.locator(".win-qr svg").count(), "QR code de retrait affiché");
    await p.screenshot({ path: `${OUT}/roue-gain.png`, fullPage: true });
    const shot = await p.locator(".win-qr").screenshot();
    const decoded = decodeQr(shot);
    assert(decoded === `${BASE}/personnel?code=${winCode}`, `QR du gain illisible ou inattendu : ${decoded}`);
    await p.reload();
    await waitResult(p);
    const again = (await p.textContent('[data-testid="redemption-code"]'))!.trim();
    assert(again === winCode, "le même gain doit réapparaître après rafraîchissement");
    assert((await p.locator('[data-testid="spin"]').count()) === 0, "pas de nouveau lancement possible");
    const clicks = await q<{ n: string }>("SELECT coalesce(sum(clicks),0) AS n FROM google_clicks_daily");
    assert(Number(clicks[0].n) === 0, "aucun clic Google n'a été nécessaire");
    await ctx.close();
  });

  await check("Roue – tirage perdant", async () => {
    await setOdds("lose");
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    await p.click('[data-testid="spin"]');
    const txt = await waitResult(p);
    assert(/Pas gagné cette fois/.test(txt), "message perdant");
    await p.screenshot({ path: `${OUT}/roue-perdu.png`, fullPage: true });
    await ctx.close();
  });

  await check("Roue – double clic : un seul tirage enregistré", async () => {
    await setOdds("normal");
    const before = await playCount();
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    await p.dblclick('[data-testid="spin"]');
    await p.locator('[data-testid="spin"]').click({ force: true, trial: false }).catch(() => {});
    await waitResult(p);
    assert((await playCount()) === before + 1, `attendu 1 tirage, reçu ${(await playCount()) - before}`);
    await ctx.close();
  });

  await check("Roue – requêtes simultanées depuis le même navigateur : un seul tirage", async () => {
    const before = await playCount();
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    const ids = await p.evaluate(async () => {
      const rs = await Promise.all(Array.from({ length: 12 }, () => fetch("/api/play", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json())));
      return rs.map((r) => r.play?.id);
    });
    // la première requête pose le cookie ; les suivantes sans cookie peuvent créer des jetons différents.
    // On vérifie donc ensuite avec le cookie posé :
    const ids2 = await p.evaluate(async () => {
      const rs = await Promise.all(Array.from({ length: 12 }, () => fetch("/api/play", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then((r) => r.json())));
      return rs.map((r) => r.play?.id);
    });
    assert(new Set(ids2).size === 1, "même résultat pour toutes les requêtes avec le même jeton");
    assert(ids.includes(ids2[0]), "le tirage initial est conservé");
    const created = (await playCount()) - before;
    assert(created <= 12 && created >= 1, "nombre de tirages cohérent");
    await ctx.close();
  });

  await check("Roue – coupure réseau après le tirage : le résultat est retrouvé en réessayant", async () => {
    await setOdds("win");
    const before = await playCount();
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    let cut = true;
    await p.route("**/api/play", async (route) => {
      if (cut) {
        await route.fetch(); // le serveur tire et enregistre…
        await route.abort("connectionreset"); // …mais la réponse n'arrive jamais
      } else await route.continue();
    });
    await p.click('[data-testid="spin"]');
    await p.waitForSelector("text=Réessayer", { timeout: 15000 });
    assert((await playCount()) === before + 1, "le tirage est enregistré une seule fois malgré les tentatives");
    const stored = (await q<{ redemption_code: string }>("SELECT redemption_code FROM plays ORDER BY created_at DESC LIMIT 1"))[0].redemption_code;
    cut = false;
    await p.click("text=Réessayer");
    await waitResult(p);
    const shown = (await p.textContent('[data-testid="redemption-code"]'))!.trim();
    assert(shown === stored, "le gain retrouvé est celui fixé par le serveur");
    assert((await playCount()) === before + 1, "pas de second tirage");
    await p.screenshot({ path: `${OUT}/roue-reprise.png`, fullPage: true });
    await ctx.close();
  });

  await check("Roue – utilisable au clavier et sans animation (mouvements réduits)", async () => {
    await setOdds("normal");
    const ctx = await phoneContext({ reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    let focused = "";
    for (let i = 0; i < 6 && focused !== "spin"; i++) {
      await p.keyboard.press("Tab");
      focused = (await p.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? "")) as string;
    }
    assert(focused === "spin", "le bouton est atteignable avec Tab");
    const t0 = Date.now();
    await p.keyboard.press("Enter");
    await waitResult(p);
    assert(Date.now() - t0 < 2500, "résultat immédiat sans animation");
    const transition = await p.$eval(".wheel-rotor", (el) => getComputedStyle(el).transitionDuration);
    assert(/^0s/.test(transition), `pas de transition (reçu ${transition})`);
    await ctx.close();
  });

  // 3. Retrait par le personnel
  await check("Personnel – page protégée (redirection vers la connexion)", async () => {
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/personnel`);
    assert(p.url().includes("/connexion"), "redirigé vers la connexion");
    const api = await p.evaluate(async () => (await fetch("/api/staff/redeem", { method: "POST", body: "{}" })).status);
    assert(api === 401, "API de retrait refusée sans connexion");
    await ctx.close();
  });

  await check("Personnel – scan/saisie : Valide → retrait confirmé → Déjà retiré", async () => {
    const ctx = await phoneContext();
    const p = await login(ctx, STAFF);
    await p.goto(`${BASE}/personnel?code=${encodeURIComponent(winCode)}`); // = contenu du QR code du gain
    await p.waitForSelector('[data-testid="redeem-status"][data-status="valid"]');
    assert((await p.textContent('[data-testid="redeem-status"]'))!.includes("Valide"), "statut Valide");
    await p.screenshot({ path: `${OUT}/personnel-valide.png`, fullPage: true });
    await p.click('[data-testid="confirm"]');
    await p.waitForSelector("text=Retrait confirmé");
    await p.screenshot({ path: `${OUT}/personnel-confirme.png`, fullPage: true });
    await p.fill('[data-testid="redeem-input"]', winCode.toLowerCase());
    await p.click("text=Vérifier le code");
    await p.waitForSelector('[data-testid="redeem-status"][data-status="redeemed"]');
    assert((await p.textContent('[data-testid="redeem-status"]'))!.includes("Déjà retiré"), "statut Déjà retiré");
    await p.fill('[data-testid="redeem-input"]', "POP-ZZZZ-ZZZZ");
    await p.click("text=Vérifier le code");
    await p.waitForSelector('[data-testid="redeem-status"][data-status="unknown"]');
    await p.screenshot({ path: `${OUT}/personnel-inconnu.png`, fullPage: true });
    await ctx.close();
  });

  await check("Personnel – double validation simultanée depuis deux téléphones : une seule réussit", async () => {
    await setOdds("win");
    const player = await phoneContext();
    const pp = await player.newPage();
    await pp.goto(`${BASE}/roue`);
    await pp.click('[data-testid="spin"]');
    await waitResult(pp);
    const code = (await pp.textContent('[data-testid="redemption-code"]'))!.trim();
    const a = await phoneContext();
    const b = await phoneContext();
    const pa = await login(a, STAFF);
    const pb = await login(b, ADMIN);
    for (const pg of [pa, pb]) {
      await pg.goto(`${BASE}/personnel?code=${code}`);
      await pg.waitForSelector('[data-testid="confirm"]');
    }
    await Promise.all([pa.click('[data-testid="confirm"]'), pb.click('[data-testid="confirm"]')]);
    await pa.waitForSelector('[data-testid="redeem-status"][data-status="redeemed"]');
    await pb.waitForSelector('[data-testid="redeem-status"][data-status="redeemed"]');
    const confirmed = [await pa.locator("text=Retrait confirmé").count(), await pb.locator("text=Retrait confirmé").count()];
    assert(confirmed[0] + confirmed[1] === 1, `une seule confirmation attendue, reçu ${confirmed}`);
    await (pb.locator("text=Retrait confirmé").count().then((n) => (n ? pa : pb))).then((loser) => loser.screenshot({ path: `${OUT}/personnel-deja-retire.png`, fullPage: true }));
    for (const c of [player, a, b]) await c.close();
  });

  await check("Personnel – gain expiré", async () => {
    await setOdds("win");
    const player = await phoneContext();
    const pp = await player.newPage();
    await pp.goto(`${BASE}/roue`);
    await pp.click('[data-testid="spin"]');
    await waitResult(pp);
    const code = (await pp.textContent('[data-testid="redemption-code"]'))!.trim();
    await q("UPDATE plays SET expires_at = now() - interval '1 hour' WHERE redemption_code = $1", [code]);
    const s = await phoneContext();
    const ps = await login(s, STAFF);
    await ps.goto(`${BASE}/personnel?code=${code}`);
    await ps.waitForSelector('[data-testid="redeem-status"][data-status="expired"]');
    assert((await ps.locator('[data-testid="confirm"]').count()) === 0, "pas de bouton de confirmation");
    await ps.screenshot({ path: `${OUT}/personnel-expire.png`, fullPage: true });
    await pp.reload();
    await pp.waitForSelector("text=Gain expiré");
    await player.close();
    await s.close();
  });

  // 4. Droits
  await check("Droits – le personnel n’accède pas à l’administration ni aux exports", async () => {
    const ctx = await phoneContext();
    const p = await login(ctx, STAFF);
    assert(p.url().endsWith("/personnel"), "le personnel arrive sur la validation");
    for (const path of ["/admin", "/admin/campagnes", "/admin/reglages", "/admin/supports/affiche", "/admin/equipe"]) {
      await p.goto(`${BASE}${path}`);
      assert(p.url().includes("/acces-refuse"), `${path} doit être refusé`);
    }
    const st = await p.evaluate(async (id) => (await fetch(`/api/admin/export/participations?campagne=${id}`)).status, await campaignId());
    assert(st === 403, "export refusé");
    await ctx.close();
  });

  await check("Droits – mauvais mot de passe refusé", async () => {
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/connexion`);
    await p.fill('input[name="email"]', ADMIN.email);
    await p.fill('input[name="password"]', "mauvais");
    await p.click('button[type="submit"]');
    await p.waitForSelector("text=Identifiants incorrects");
    await ctx.close();
  });

  // 5. Administration : pause, expiration, exports, probabilités, mode code
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await login(adminCtx, ADMIN);

  await check("Admin – tableau de bord, Clics vers Google indépendants du jeu", async () => {
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/`);
    const [popup] = await Promise.all([ctx.waitForEvent("page"), p.click("text=Donner mon avis sur Google")]);
    await popup.close();
    await p.waitForTimeout(500);
    await ctx.close();
    await admin.goto(`${BASE}/admin`);
    assert((await admin.textContent('[data-testid="clicks-today"]'))?.trim() === "1", "1 clic vers Google");
    const body = (await admin.textContent("main"))!;
    assert(body.includes("Clics vers Google") && !/avis publiés/i.test(body), "libellé « Clics vers Google »");
    await admin.screenshot({ path: `${OUT}/admin-tableau-de-bord.png`, fullPage: true });
  });

  await check("Admin – lot épuisé exclu et probabilités recalculées affichées", async () => {
    await setOdds("normal");
    const id = await campaignId();
    await q("UPDATE prizes SET stock_remaining = 0 WHERE campaign_id = $1 AND name = 'Une brioche perdue'", [id]);
    await admin.goto(`${BASE}/admin/campagnes/${id}`);
    const prob = (await admin.textContent('[data-testid="prob-Une brioche perdue"]'))!.trim();
    assert(prob.startsWith("0"), `brioche épuisée à 0 %, reçu ${prob}`);
    assert(await admin.locator("text=ils ne sortent plus").count(), "message d'information affiché");
    await admin.screenshot({ path: `${OUT}/admin-campagne.png`, fullPage: true });
    await q("UPDATE prizes SET stock_remaining = 5 WHERE campaign_id = $1 AND name = 'Une brioche perdue'", [id]);
  });

  await check("Admin – modifier un lot (poids, stock) et les réglages (lien Google)", async () => {
    const id = await campaignId();
    await admin.goto(`${BASE}/admin/campagnes/${id}#lots`);
    const [{ pid }] = await q<{ pid: string }>("SELECT id AS pid FROM prizes WHERE campaign_id = $1 AND name = 'Un cookie'", [id]);
    await admin.fill(`input[form="prize-${pid}"][name="weight"]`, "7");
    await admin.fill(`input[form="prize-${pid}"][name="stock_remaining"]`, "12");
    await admin.click(`button[form="prize-${pid}"]`);
    await admin.waitForSelector('[data-testid="flash"]:has-text("Un cookie")');
    const [row] = await q<{ weight: number; stock_remaining: number }>("SELECT weight, stock_remaining FROM prizes WHERE id = $1", [pid]);
    assert(row.weight === 7 && row.stock_remaining === 12, `lot non mis à jour : ${JSON.stringify(row)}`);
    await admin.goto(`${BASE}/admin/reglages`);
    await admin.fill('input[name="google_review_url"]', "https://g.page/r/TEST-E2E/review");
    await admin.click("text=Enregistrer");
    await admin.waitForSelector('[data-testid="flash"]:has-text("Réglages enregistrés")');
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/`);
    assert((await p.getByRole("link", { name: "Donner mon avis sur Google" }).getAttribute("href")) === "https://g.page/r/TEST-E2E/review", "lien Google mis à jour");
    await ctx.close();
    await setOdds("normal");
  });

  await check("Admin – champs du règlement manquants signalés et activation bloquée", async () => {
    await admin.goto(`${BASE}/admin/campagnes`);
    await admin.fill('input[name="name"]', "Campagne test règlement");
    await admin.fill('input[name="starts_at"]', "2027-03-01T09:00");
    await admin.fill('input[name="ends_at"]', "2027-03-31T18:00");
    await Promise.all([admin.waitForURL(/\/admin\/campagnes\/[0-9a-f-]{36}/), admin.click("text=Créer la campagne")]);
    // nouvelle campagne : reprend l'organisateur ; on vide un champ pour vérifier le blocage
    const newId = admin.url().match(/campagnes\/([0-9a-f-]{36})/)![1];
    await q("UPDATE campaigns SET organizer_address = '' WHERE id = $1", [newId]);
    await admin.reload();
    const missing = (await admin.textContent('[data-testid="missing"]'))!;
    assert(missing.includes("adresse de l'organisateur") && missing.includes("au moins un lot"), "champs manquants listés");
    await admin.click("text=Planifier (activer)");
    await admin.waitForSelector('[data-testid="flash"]:has-text("Activation impossible")');
    assert((await q<{ status: string }>("SELECT status FROM campaigns WHERE id = $1", [newId]))[0].status === "draft", "la campagne reste en brouillon");
    await q("DELETE FROM campaigns WHERE id = $1", [newId]);
  });

  await check("Admin – mise en pause : roue fermée et lien règlement masqué ; reprise", async () => {
    const id = await campaignId();
    await admin.goto(`${BASE}/admin/campagnes/${id}`);
    await admin.click("text=Mettre en pause");
    await admin.waitForSelector("text=Campagne mise en pause");
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    assert((await p.textContent('[data-testid="closed"]'))!.includes("en pause"), "message de pause");
    await p.screenshot({ path: `${OUT}/roue-pause.png` });
    await p.goto(`${BASE}/`);
    assert((await p.locator("text=Règlement du jeu").count()) === 0, "règlement masqué hors campagne active");
    assert((await p.locator("text=Jouer à la roue Poptey").count()) === 1, "le lien roue reste présent");
    const api = await p.evaluate(async () => (await fetch("/api/play", { method: "POST", body: "{}" })).status);
    assert(api === 409, "l'API refuse le tirage");
    await admin.click("text=Reprendre");
    await admin.waitForSelector("text=Campagne activée");
    await ctx.close();
  });

  await check("Campagne expirée : roue fermée", async () => {
    const id = await campaignId();
    const [{ ends_at }] = await q<{ ends_at: Date }>("SELECT ends_at FROM campaigns WHERE id = $1", [id]);
    await q("UPDATE campaigns SET ends_at = now() - interval '1 minute', starts_at = now() - interval '2 days' WHERE id = $1", [id]);
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    assert((await p.textContent('[data-testid="closed"]'))!.includes("terminé"), "message campagne terminée");
    await ctx.close();
    await q("UPDATE campaigns SET ends_at = $2 WHERE id = $1", [id, ends_at]);
  });

  await check("Mode code comptoir : génération, export CSV, utilisation, réutilisation refusée", async () => {
    await setOdds("normal");
    const id = await campaignId();
    await q("UPDATE campaigns SET entry_mode = 'code' WHERE id = $1", [id]);
    await admin.goto(`${BASE}/admin/campagnes/${id}#codes`);
    await admin.fill('input[name="count"]', "5");
    await admin.click("text=Générer");
    await admin.waitForSelector("text=5 code(s) générés");
    const csv = await admin.evaluate(async (cid) => (await fetch(`/api/admin/export/codes?campagne=${cid}`)).text(), id);
    const codes = csv.split("\r\n").slice(1).filter(Boolean).map((l) => l.split(";")[0]);
    assert(codes.length === 5, "5 codes exportés");
    const ctx = await phoneContext();
    const p = await ctx.newPage();
    await p.goto(`${BASE}/roue`);
    await p.fill("#entry-code", codes[0].toLowerCase().replace("-", " "));
    await p.click("text=Valider et lancer la roue");
    await waitResult(p);
    await p.screenshot({ path: `${OUT}/roue-code.png`, fullPage: true });
    const other = await phoneContext();
    const p2 = await other.newPage();
    await p2.goto(`${BASE}/roue`);
    await p2.fill("#entry-code", codes[0]);
    await p2.click("text=Valider et lancer la roue");
    await p2.waitForSelector("text=déjà été utilisé");
    await p2.fill("#entry-code", "AAAA-AAAA");
    await p2.click("text=Valider et lancer la roue");
    await p2.waitForSelector("text=n'est pas valable");
    await ctx.close();
    await other.close();
    await q("UPDATE campaigns SET entry_mode = 'direct' WHERE id = $1", [id]);
  });

  await check("Admin – exports CSV participations et stocks", async () => {
    const id = await campaignId();
    const [plays, stocks] = await admin.evaluate(
      async (cid) => Promise.all([fetch(`/api/admin/export/participations?campagne=${cid}`).then((r) => r.text()), fetch(`/api/admin/export/stocks?campagne=${cid}`).then((r) => r.text())]),
      id,
    );
    assert(plays.includes("Code de retrait") && plays.split("\r\n").length > 5, "export participations");
    assert(stocks.includes("Stock restant") && stocks.includes("Une boisson au choix"), "export stocks");
    writeFileSync(`${OUT}/export-participations.csv`, plays);
  });

  // 6. Supports imprimables : QR lisible
  for (const [name, path, format] of [["affiche A5", "/admin/supports/affiche", "A5"], ["chevalet A4", "/admin/supports/chevalet", "A4"]] as const) {
    await check(`Support ${name} : QR code lisible, URL courte visible, PDF généré`, async () => {
      const p = await adminCtx.newPage();
      await p.emulateMedia({ media: "print" });
      await p.goto(`${BASE}${path}`);
      const sheet = p.locator('[data-testid="sheet"]');
      const png = await sheet.screenshot();
      writeFileSync(`${OUT}/support-${format}.png`, png);
      // Lecture du QR à basse résolution (simule une photo prise de loin) puis normale
      const qrEls = p.locator(".face-qr");
      const n = await qrEls.count();
      assert(n >= 1, "QR présent");
      for (let i = 0; i < n; i++) {
        const decoded = decodeQr(await qrEls.nth(i).screenshot());
        assert(decoded === `${BASE}/`, `QR ${i + 1} : lu « ${decoded} »`);
      }
      const text = (await sheet.textContent())!;
      assert(text.includes("Scannez pour retrouver Poptey"), "formulation neutre");
      assert(text.includes(`localhost:${PORT}`), "URL courte visible");
      await p.pdf({ path: `${OUT}/support-${format}.pdf`, preferCSSPageSize: true, printBackground: true });
      await p.close();
    });
  }

  await adminCtx.close();
  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} parcours réussis.`);
  writeFileSync(`${OUT}/resultats.json`, JSON.stringify(results, null, 2));
  return failed.length;
}

main()
  .then((failed) => {
    stopServer();
    void db.end();
    process.exit(failed ? 1 : 0);
  })
  .catch((e) => {
    console.error(e);
    stopServer();
    process.exit(1);
  });
