/* Données initiales (organisateur : POPTEY CLICHY, source societe.com / RNE, vérifié le 03/12/2026) et lots de démonstration : réglages, comptes admin/personnel, campagne active avec lots modifiables. */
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

  const c = await client.query<{ id: string }>(
    `INSERT INTO campaigns (name, status, starts_at, ends_at, entry_mode, prize_validity_days, redemption_conditions,
       organizer_name, organizer_address, organizer_registration, participation_conditions, draw_terms, redemption_terms)
     VALUES ($1, 'active', now() - interval '1 hour', now() + interval '60 days', 'direct', 30, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      "Roue Poptey (démo)",
      "Lot à retirer au comptoir de Poptey Brunch, sur présentation de ce code ou du QR code, avant la date indiquée. Une boisson ou un produit offert par gain, non échangeable, non remboursable, non cumulable.",
      "POPTEY CLICHY, SARL au capital de 800 €, représentée par son gérant, Ouissem Satouri",
      "Siège social : 2 rue des Apennins, 75017 Paris. Établissement : Poptey Brunch, 118 avenue de Clichy, 75017 Paris",
      "RCS Paris 938 431 814 – SIRET 938 431 814 00012 – TVA FR46938431814",
      "Jeu gratuit et sans obligation d’achat, ouvert à toute personne physique se rendant chez Poptey Brunch (118 avenue de Clichy, 75017 Paris) ou accédant à la page du jeu. Les mineurs participent sous la responsabilité de leur représentant légal. La participation est indépendante du dépôt d’un avis en ligne et de son contenu.",
      "Chaque participation donne lieu à un tirage instantané réalisé par le serveur. Les chances de gain dépendent des poids attribués à chaque lot et des stocks restants.",
      "Les lots sont à retirer exclusivement au comptoir de Poptey Brunch, aux heures d’ouverture, sur présentation du code de retrait. Aucun envoi postal.",
    ],
  );
  const cid = c.rows[0].id;
  const prizes = [
    { name: "Un café offert", stock: 30, weight: 15, color: "#FFC83D", order: 1 },
    { name: "Un cookie offert", stock: 20, weight: 10, color: "#FF8FB1", order: 2 },
    { name: "Une brioche perdue offerte", stock: 5, weight: 3, color: "#8EE3C8", order: 3 },
  ];
  for (const p of prizes) {
    await client.query(
      `INSERT INTO prizes (campaign_id, name, stock_initial, stock_remaining, weight, color, sort_order)
       VALUES ($1, $2, $3, $3, $4, $5, $6)`,
      [cid, p.name, p.stock, p.weight, p.color, p.order],
    );
  }
  await client.query(
    `INSERT INTO prizes (campaign_id, name, is_losing, weight, color, sort_order) VALUES ($1, 'Pas gagné cette fois', true, 72, '#F3E9DD', 999)`,
    [cid],
  );
  console.log("Campagne de démonstration « Roue Poptey (démo) » créée et active.");
  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
