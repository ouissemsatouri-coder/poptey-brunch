# Poptey Brunch – avis Google et roue Poptey

Application web mobile, en français, pour Poptey Brunch :

- **Page d’accueil de comptoir** ouverte par un QR code fixe : bouton « Donner mon avis sur Google » (lien officiel, nouvel onglet) et lien « Jouer à la roue Poptey ».
- **Roue Poptey** : jeu gratuit, sans achat, sans compte, sans e‑mail ni téléphone. Tirage côté serveur, lots avec stock et poids, gains à retirer au comptoir.
- **Espace équipe** : validation des gains par scan du QR code ou saisie du code.
- **Administration** : réglages de marque, lien Google, campagnes, lots, règlement, codes de participation, supports imprimables, statistiques et exports CSV.

Le jeu est **totalement indépendant** de Google : la roue est accessible dès l’arrivée, sans clic préalable, sans redirection automatique, sans notation interne ni vérification d’avis. Les clics vers Google sont comptés à part, de façon agrégée par jour, et ne sont jamais présentés comme des avis publiés.

## Stack

- Next.js 15 (App Router) + React 19 + TypeScript
- PostgreSQL 14+ (requêtes SQL via `pg`, migrations SQL dans `db/migrations`)
- `qrcode` (QR codes SVG), `jsqr` (scan caméra côté équipe), `bcryptjs` (mots de passe)
- Tests : Vitest (logique de tirage et concurrence sur une vraie base) et Playwright (parcours navigateur mobile)

## Lancer le projet en local

Prérequis : Node.js 20.6 ou plus récent (22 recommandé) et PostgreSQL 14 ou plus récent.

```bash
git clone https://github.com/ouissemsatouri-coder/poptey-brunch.git
cd poptey-brunch
npm install
cp .env.example .env              # puis adaptez DATABASE_URL et SESSION_SECRET
createdb poptey                   # ou : psql -c 'CREATE DATABASE poptey'
npm run db:setup                  # migrations + données de démonstration
npm run dev                       # http://localhost:3000
```

Avec Docker pour PostgreSQL :

```bash
docker run -d --name poptey-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=poptey -p 5432:5432 postgres:16
# DATABASE_URL=postgres://postgres:postgres@localhost:5432/poptey (valeur par défaut de .env.example)
```

Comptes de démonstration créés par `npm run db:seed` (modifiables dans `.env` avant le seed) :

| Rôle | E‑mail | Mot de passe | Accès |
| --- | --- | --- | --- |
| Administrateur | `admin@poptey.local` | `PopteyAdmin2026!` | tout (`/admin`) |
| Personnel | `equipe@poptey.local` | `PopteyEquipe2026!` | validation des gains uniquement (`/personnel`) |

Pages utiles :

| URL | Rôle |
| --- | --- |
| `/` | Page d’accueil ouverte par le QR code (URL stable, indépendante de la campagne) |
| `/roue` | Roue Poptey |
| `/reglement` | Règlement de la campagne en cours |
| `/gain/<id>` | Gain en plein écran (à garder en capture d’écran) |
| `/connexion` | Connexion équipe |
| `/personnel` | Validation des gains (scan ou saisie) |
| `/admin` | Administration |

## Tests

```bash
# Tests serveur (tirage, stock, concurrence, codes, retraits) sur une base dédiée, recréée à chaque lancement
createdb poptey_test
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/poptey_test npm test

# Parcours navigateur mobile (Chromium) : nécessite un build et une base dédiée, effacée à chaque lancement
npx playwright install chromium
npm run build
E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/poptey_e2e npm run e2e
# Captures d'écran, PDF des supports et résultats : dossier e2e-output/
```

## Déployer

L’application est un serveur Next.js standard relié à une base PostgreSQL. Exemple avec un hébergeur Node (Render, Railway, Scalingo, Clever Cloud, un VPS…) et une base PostgreSQL managée :

1. **Créer la base PostgreSQL** et récupérer son URL de connexion.
2. **Créer le service web** depuis ce dépôt GitHub.
   - Commande de build : `npm ci && npm run build`
   - Commande de démarrage : `npm run db:migrate && npm start` (les migrations déjà appliquées sont ignorées)
3. **Variables d’environnement** (voir `.env.example`) :
   - `DATABASE_URL` : URL de la base (ajoutez `DATABASE_SSL=true` si l’hébergeur impose SSL sans certificat reconnu)
   - `PUBLIC_BASE_URL` : l’adresse publique définitive, par exemple `https://jeu.poptey.fr` (sans « / » final)
   - `SESSION_SECRET` : 32 caractères aléatoires (`openssl rand -hex 32`)
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_STAFF_EMAIL`, `SEED_STAFF_PASSWORD` : comptes initiaux
4. **Une seule fois**, lancer les données initiales : `npm run db:seed` (depuis la console de l’hébergeur). Le seed ne recrée rien si des campagnes existent déjà.
5. **Nom de domaine** : voir « Adresse publique sur poptey.fr » ci‑dessous. Le domaine doit correspondre à `PUBLIC_BASE_URL` et être servi en HTTPS.
6. Connectez‑vous sur `/connexion` avec le compte administrateur, puis suivez la liste « À finaliser avant l’ouverture au public » du tableau de bord.

### Version de test sur Render (gratuit, en 5 minutes)

Le fichier `render.yaml` décrit tout : le site et une base PostgreSQL gratuite.

1. Créez un compte sur [render.com](https://render.com) en vous connectant avec GitHub.
2. **New › Blueprint**, autorisez l’accès au dépôt `poptey-brunch`, choisissez la branche à tester, puis **Apply**.
3. Laissez `PUBLIC_BASE_URL` vide quand Render le demande : l’adresse `https://poptey-brunch-xxxx.onrender.com` est utilisée automatiquement.
4. Attendez la fin du déploiement (5 à 10 minutes), puis ouvrez l’adresse sur votre téléphone. Les comptes de démonstration sont ceux du seed (voir plus haut) : changez les mots de passe dans **Admin › Équipe**.

Limites de l’offre gratuite : le site se met en veille après 15 minutes sans visite (premier chargement d’environ 1 minute) et la base gratuite expire au bout de 30 jours. C’est fait pour tester, pas pour la production.

> Vercel fonctionne aussi (base Neon, Supabase ou Vercel Postgres). Dans ce cas lancez `npm run db:migrate` et `npm run db:seed` depuis votre poste avec la `DATABASE_URL` de production.

## Adresse publique sur poptey.fr

Le site vitrine de Poptey Brunch est `www.poptey.fr`. L’application est servie **sur un sous‑domaine dédié**, recommandé : **`jeu.poptey.fr`**. Le site actuel n’est pas modifié.

1. Chez l’hébergeur de l’application, ajoutez le domaine personnalisé `jeu.poptey.fr` (le certificat HTTPS est généralement automatique).
2. Chez le gestionnaire DNS de `poptey.fr`, créez l’enregistrement indiqué par l’hébergeur, en général :
   `jeu   CNAME   <adresse-fournie-par-l-hebergeur>.`
3. Définissez `PUBLIC_BASE_URL=https://jeu.poptey.fr` et redémarrez l’application.
4. Laissez « URL courte » vide dans Réglages : `jeu.poptey.fr` sera imprimé sous le QR code. Imprimez les supports seulement après cette étape.

Pourquoi un sous‑domaine plutôt que `www.poptey.fr/jeu` : l’application et le site vitrine restent indépendants (hébergement, mises à jour, pannes), et l’adresse du QR code reste courte et stable. Si vous préférez un autre nom (`avis.poptey.fr`, `roue.poptey.fr`…), il suffit de l’utiliser à la place, avant d’imprimer.

En option, un lien « Jouer à la roue » ou « Donner votre avis » sur `www.poptey.fr` peut pointer vers `https://jeu.poptey.fr/`.

## Où renseigner les informations de Poptey Brunch

| Information | Où |
| --- | --- |
| **URL publique** (encodée dans le QR code) | Variable `PUBLIC_BASE_URL`, recommandé : `https://jeu.poptey.fr`. Elle ne change pas d’une campagne à l’autre : changez‑la seulement si vous changez de domaine, puis réimprimez les supports. |
| **Lien d’avis Google** | Prérempli par le seed avec le lien officiel de la fiche « Poptey brunch » (118 Av. de Clichy, 75017 Paris) : `https://search.google.com/local/writereview?placeid=ChIJ04oWe6Bv5kcRd-3b72Exftc`. Modifiable dans Admin → **Réglages**. Alternative : le lien court de Google Business Profile (« Demander des avis », `https://g.page/r/…/review`). |
| **Logo** | Logo Poptey fourni (converti depuis l’Illustrator) : `public/brand/logo-poptey.webp` (web, chargé par le seed), `logo-poptey.svg` (vectoriel) et `logo-poptey-impression.png` (2400 px, fond transparent). Remplaçable dans Admin → **Réglages** → Logo (PNG, JPEG ou WebP). Sans logo, le nom est affiché. Couleurs et URL courte imprimée au même endroit. |
| **Lots** | Admin → **Campagnes** → la campagne → « Lots, stocks et poids de tirage » (nom, description, visuel, couleur, stock, poids, actif). |
| **Règlement** | Admin → **Campagnes** → la campagne → « Règlement du jeu » (organisateur, adresse, SIRET/RCS, conditions de participation, tirage, retrait). Dates, mode, lots et durée de validité sont ajoutés automatiquement. Les champs manquants sont listés et bloquent l’activation. Le seed préremplit l’organisateur avec les données publiques de **POPTEY CLICHY** (SARL au capital de 800 €, siège 2 rue des Apennins 75017 Paris, RCS Paris 938 431 814, gérant Ouissem Satouri ; source societe.com / RNE au 03/12/2026) : à relire avant activation. |
| **Comptes de l’équipe** | Admin → **Équipe** (rôles Administrateur ou Personnel). Remplacez les comptes `@poptey.local`. |
| **Supports imprimables** | Admin → **Supports imprimables** : affiche A5 et chevalet A4 plié, avec le QR code public. |

## Fonctionnement du jeu

### Modes de participation (par campagne)

- **Accès direct** : un jeton anonyme aléatoire (cookie technique `poptey_joueur`) limite à une participation par navigateur et par campagne. C’est une protection contre les doublons simples, pas une garantie d’une participation unique par personne (navigation privée, autre téléphone…), et c’est présenté ainsi au public et dans le règlement.
- **Code comptoir** : l’équipe génère des codes à usage unique (Admin → campagne → Codes), les exporte en CSV ou imprime une planche de tickets, et les distribue gratuitement. Le client saisit son code avant de lancer la roue. Le code n’a aucun lien avec Google.

### Tirage

Deux modes, au choix par campagne (Admin → campagne → Paramètres) :

- **Réserve** (campagne « La Roue Poptey » : 1 000 résultats dont 280 gagnants) : chaque résultat, « Pas gagné cette fois » compris, a un nombre d’exemplaires. À chaque participation, un exemplaire restant est tiré au sort puis retiré de la réserve (tirage sans remise, équivalent à une liste mélangée à l’avance). Le jeu se ferme quand la réserve est vide ou que le plafond de participations est atteint.
- **Poids** : probabilités fixes selon les poids, « Pas gagné cette fois » illimité (règles détaillées ci‑dessous).

### Règlement en texte libre

Le règlement complet se saisit dans Admin → campagne → Règlement. Les lignes « Article … » deviennent des titres, les colonnes séparées par des tabulations un tableau. `{debut}`, `{fin}`, `{validite}` et `{max_participations}` sont remplacés automatiquement. Tout texte entre crochets (`[adresse e-mail de contact]`…) est signalé et bloque l’activation. Le texte initial est dans `db/seed/reglement-la-roue-poptey.txt`.

### Détails du tirage

- Fait **sur le serveur** avec `crypto.randomInt` (générateur cryptographique), une seule fois ; la roue s’anime ensuite jusqu’au segment déjà fixé.
- Pondéré par les **poids** des résultats disponibles. Les lots épuisés ou désactivés sont exclus et les probabilités sont recalculées sur les poids restants ; l’administrateur voit, pour chaque lot, la probabilité « si tout est en stock » et la probabilité actuelle.
- Le résultat **« Pas gagné cette fois »** est obligatoire et toujours disponible : s’il ne reste plus aucun lot (ou si tous les poids sont à 0), c’est lui qui sort.
- Une seule **transaction PostgreSQL** enregistre le tirage, consomme le code et décrémente le stock (`UPDATE … WHERE stock_remaining > 0` + contrainte `CHECK (stock_remaining >= 0)`) : le stock ne peut pas devenir négatif.
- **Doublons** : verrou par navigateur (`pg_advisory_xact_lock`) et index unique en mode direct ; verrou `FOR UPDATE` sur le code en mode comptoir ; verrou des lots pour sérialiser les tirages concurrents. Un double clic, un rafraîchissement, une requête rejouée après une coupure ou des requêtes simultanées renvoient **le même résultat** au lieu d’un nouveau tirage.

### Gains

- Affichage immédiat : nom du lot, date d’expiration (fuseau Europe/Paris), conditions de retrait, code `POP-XXXX-XXXX` et QR code. Le gain réapparaît après rafraîchissement (`/roue`) et dispose d’une page dédiée `/gain/<id>`.
- Le QR code du gain contient `PUBLIC_BASE_URL/personnel?code=…` : scanné avec l’appareil photo d’un téléphone connecté au compte équipe, il ouvre directement la fiche ; la page `/personnel` propose aussi un scanner intégré et la saisie manuelle.
- Statuts affichés : **Valide**, **Déjà retiré**, **Expiré**, **Code inconnu**. La confirmation est un `UPDATE` conditionnel unique : si deux personnes valident en même temps, une seule réussit.

### Données

Aucune donnée personnelle côté joueurs. Les exports CSV (séparateur `;`, compatibles Excel) contiennent les participations, gains, retraits, stocks et codes. Les « Clics vers Google » sont un simple compteur journalier, sans lien avec le jeu ni avec un visiteur.

## Structure

```
db/migrations/        Schéma SQL
scripts/              migrate.ts, seed.ts (démo), e2e.ts (parcours navigateur)
src/lib/              Tirage (draw.ts, game.ts), retraits (redeem.ts), auth, campagnes, dates Europe/Paris
src/components/       Roue, carte de gain, scanner équipe, supports imprimables
src/app/              Pages publiques, /personnel, /admin et routes API
tests/                Tests Vitest sur base réelle (concurrence, stock, codes, retraits)
```
