-- Poptey Brunch : schéma initial
-- Toutes les dates sont stockées en UTC (timestamptz) et affichées en Europe/Paris.

CREATE TABLE assets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime        text NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  data        bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Réglages de l'établissement (une seule ligne)
CREATE TABLE settings (
  id                 int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  establishment_name text NOT NULL DEFAULT 'Poptey Brunch',
  google_review_url  text NOT NULL DEFAULT '',
  logo_asset_id      uuid REFERENCES assets(id) ON DELETE SET NULL,
  brand_primary      text NOT NULL DEFAULT '#C2410C',
  brand_accent       text NOT NULL DEFAULT '#FFC83D',
  short_url          text NOT NULL DEFAULT '',
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL UNIQUE,
  name           text NOT NULL,
  password_hash  text NOT NULL,
  role           text NOT NULL CHECK (role IN ('admin', 'staff')),
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_sessions (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE campaigns (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      text NOT NULL,
  status                    text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused')),
  starts_at                 timestamptz NOT NULL,
  ends_at                   timestamptz NOT NULL,
  entry_mode                text NOT NULL DEFAULT 'direct' CHECK (entry_mode IN ('direct', 'code')),
  prize_validity_days       int NOT NULL DEFAULT 30 CHECK (prize_validity_days BETWEEN 1 AND 365),
  redemption_conditions     text NOT NULL DEFAULT '',
  organizer_name            text NOT NULL DEFAULT '',
  organizer_address         text NOT NULL DEFAULT '',
  organizer_registration    text NOT NULL DEFAULT '',
  participation_conditions  text NOT NULL DEFAULT '',
  draw_terms                text NOT NULL DEFAULT '',
  redemption_terms          text NOT NULL DEFAULT '',
  rules_extra               text NOT NULL DEFAULT '',
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- Résultats possibles de la roue : lots et résultat perdant.
CREATE TABLE prizes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id      uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name             text NOT NULL,
  description      text NOT NULL DEFAULT '',
  image_asset_id   uuid REFERENCES assets(id) ON DELETE SET NULL,
  is_losing        boolean NOT NULL DEFAULT false,
  stock_initial    int CHECK (stock_initial IS NULL OR stock_initial >= 0),
  stock_remaining  int CHECK (stock_remaining IS NULL OR stock_remaining >= 0), -- jamais négatif
  weight           int NOT NULL DEFAULT 1 CHECK (weight >= 0),
  color            text NOT NULL DEFAULT '#FFC83D',
  sort_order       int NOT NULL DEFAULT 0,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (is_losing OR (stock_remaining IS NOT NULL AND stock_initial IS NOT NULL))
);
CREATE UNIQUE INDEX prizes_one_losing_per_campaign ON prizes (campaign_id) WHERE is_losing;
CREATE INDEX prizes_campaign_idx ON prizes (campaign_id, sort_order);

-- Codes de participation à usage unique (mode comptoir)
CREATE TABLE entry_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  code         text NOT NULL UNIQUE,
  batch        text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  used_at      timestamptz
);
CREATE INDEX entry_codes_campaign_idx ON entry_codes (campaign_id);

-- Tirages. Aucune donnée personnelle : seul un jeton anonyme de navigateur, haché.
CREATE TABLE plays (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id         uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  prize_id            uuid NOT NULL REFERENCES prizes(id) ON DELETE RESTRICT,
  is_win              boolean NOT NULL,
  browser_token_hash  text NOT NULL,
  entry_code_id       uuid UNIQUE REFERENCES entry_codes(id) ON DELETE RESTRICT,
  redemption_code     text UNIQUE,
  expires_at          timestamptz,
  redeemed_at         timestamptz,
  redeemed_by         uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_win OR (redemption_code IS NOT NULL AND expires_at IS NOT NULL)),
  CHECK (redeemed_at IS NULL OR is_win)
);
-- Mode accès direct : une participation par navigateur et par campagne.
CREATE UNIQUE INDEX plays_direct_once ON plays (campaign_id, browser_token_hash) WHERE entry_code_id IS NULL;
CREATE INDEX plays_campaign_idx ON plays (campaign_id, created_at);
CREATE INDEX plays_token_idx ON plays (browser_token_hash);

-- Clics vers Google : simple compteur journalier, sans lien avec le jeu ni avec un visiteur.
CREATE TABLE google_clicks_daily (
  day     date PRIMARY KEY,
  clicks  int NOT NULL DEFAULT 0
);

INSERT INTO settings (id) VALUES (1);
