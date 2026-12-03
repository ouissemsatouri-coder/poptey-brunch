/* Données initiales (organisateur : POPTEY CLICHY, source societe.com / RNE, vérifié le 03/12/2026) et lots de démonstration : réglages, comptes admin/personnel, campagne active avec lots modifiables. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import bcrypt from "bcryptjs";

// Lien officiel de dépôt d'avis de la fiche Google « Poptey brunch » (118 Av. de Clichy, 75017 Paris),
// construit à partir de son identifiant de lieu (Place ID). Modifiable dans Admin → Réglages.
const GOOGLE_REVIEW_URL = "https://search.google.com/local/writereview?placeid=ChIJ04oWe6Bv5kcRd-3b72Exftc";

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  await client.query(
    `UPDATE settings SET google_review_url = $1 WHERE id = 1 AND google_review_url = ''`,
    [GOOGLE_REVIEW_URL],
  );

  // Logo Poptey (converti depuis le fichier Illustrator fourni) : chargé si aucun logo n'est encore défini
  const logo = await client.query<{ logo_asset_id: string | null }>("SELECT logo_asset_id FROM settings WHERE id = 1");
  if (!logo.rows[0]?.logo_asset_id) {
    const data = readFileSync(join(process.cwd(), "public", "brand", "logo-poptey.webp"));
    const a = await client.query<{ id: string }>("INSERT INTO assets (mime, data) VALUES ('image/webp', $1) RETURNING id", [data]);
    await client.query("UPDATE settings SET logo_asset_id = $1 WHERE id = 1", [a.rows[0].id]);
    console.log("Logo Poptey chargé.");
  }

  const accounts = [
    { email: process.env.SEED_ADMIN_EMAIL ?? "admin@poptey.local", password: process.env.SEED_ADMIN_PASSWORD ?? "PopteyAdmin2026!", name: "Admin Poptey", role: "admin" },
    { email: process.env.SEED_STAFF_EMAIL ?? "equipe@poptey.local", password: process.env.SEED_STAFF_PASSWORD ?? "PopteyEquipe2026!", name: "Équipe comptoir", role: "staff" },
  ];
  for (const a of accounts) {
    const res = await client.query(
      "INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING",
      [a.email.toLowerCase(), a.name, a.role, await bcrypt.hash(a.password, 12)],
    );
    console.log(res.rowCount ? `Compte ${a.role} créé : ${a.email}` : `Compte ${a.email} déjà présent`);
  }

  const existing = await client.query("SELECT 1 FROM campaigns LIMIT 1");
  if (existing.rowCount) {
    console.log("Des campagnes existent déjà : campagne de démonstration non recréée.");
    await client.end();
    return;
  }

  // Campagne « La Roue Poptey » : réserve de 1 000 résultats dont 280 gagnants (règlement fourni par Poptey).
  // Les dates sont provisoires (ouverte maintenant, pour 60 jours) : à régler dans l'administration.
  const rulesText = readFileSync(join(process.cwd(), "db", "seed", "reglement-la-roue-poptey.txt"), "utf8");
  const c = await client.query<{ id: string }>(
    `INSERT INTO campaigns (name, status, starts_at, ends_at, entry_mode, prize_validity_days, redemption_conditions,
       organizer_name, organizer_address, organizer_registration, participation_conditions, draw_terms, redemption_terms,
       draw_mode, max_plays, rules_text)
     VALUES ($1, 'active', now() - interval '1 hour', now() + interval '60 days', 'direct', 30, $2, $3, $4, $5, $6, $7, $8,
       'pool', 1000, $9)
     RETURNING id`,
    [
      "La Roue Poptey",
      "À présenter au comptoir de Poptey Brunch, 2 rue des Apennins (angle du 118 avenue de Clichy), 75017 Paris, pendant les horaires d’ouverture, avant la date indiquée. Code utilisable une seule fois. Boisson, cookie, brioche perdue et formule brunch remis gratuitement, sans achat. Gains non convertibles en espèces.",
      "POPTEY CLICHY, SARL au capital de 800 €, représentée par son gérant, Ouissem Satouri",
      "2 rue des Apennins, 75017 Paris (restaurant Poptey Brunch, à l’angle du 118 avenue de Clichy)",
      "RCS Paris 938 431 814 – SIRET 938 431 814 00012 – TVA FR46938431814",
      "Jeu gratuit et sans obligation d’achat, ouvert à toute personne physique âgée de 18 ans ou plus. Une participation par navigateur.",
      "Réserve de 1 000 résultats ; à chaque participation, tirage au sort d’un des résultats restants.",
      "Au comptoir de Poptey Brunch, 2 rue des Apennins (angle du 118 avenue de Clichy), 75017 Paris, dans les 30 jours.",
      rulesText,
    ],
  );
  const cid = c.rows[0].id;
  const prizes = [
    { name: "Une boisson au choix", description: "Parmi les boissons de la carte à 7,50 € TTC ou moins. Retrait gratuit, sans achat.", stock: 100, color: "#FFC83D" },
    { name: "Un cookie", description: "Retrait gratuit, sans achat.", stock: 50, color: "#FF8FB1" },
    { name: "Une brioche perdue", description: "Retrait gratuit, sans achat.", stock: 20, color: "#8EE3C8" },
    {
      name: "Un bon de réduction de 10 %",
      description: "Sur l’addition, pour une consommation sur place : produits à la carte, hors formules et promotions en cours. Non cumulable.",
      stock: 100,
      color: "#B9A7FF",
    },
    { name: "Une formule brunch", description: "Retrait gratuit, sans achat.", stock: 10, color: "#FF9F5A" },
  ];
  let order = 1;
  for (const p of prizes) {
    // Poids = quantité : utile seulement si l'on repasse en mode « poids »
    await client.query(
      `INSERT INTO prizes (campaign_id, name, description, stock_initial, stock_remaining, weight, color, sort_order)
       VALUES ($1, $2, $3, $4, $4, $4, $5, $6)`,
      [cid, p.name, p.description, p.stock, p.color, order++],
    );
  }
  await client.query(
    `INSERT INTO prizes (campaign_id, name, is_losing, stock_initial, stock_remaining, weight, color, sort_order)
     VALUES ($1, 'Pas gagné cette fois', true, 720, 720, 720, '#F3E9DD', 999)`,
    [cid],
  );
  console.log("Campagne « La Roue Poptey » créée (réserve de 1 000 résultats, dates provisoires à régler).");
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
