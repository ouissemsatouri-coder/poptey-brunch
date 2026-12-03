-- Mode de tirage « réserve » : chaque résultat (perdant compris) a un nombre d'exemplaires ;
-- les chances du prochain tirage = exemplaires restants / total restant.
-- Plafond de participations et règlement en texte libre.
ALTER TABLE campaigns
  ADD COLUMN draw_mode text NOT NULL DEFAULT 'weights' CHECK (draw_mode IN ('weights', 'pool')),
  ADD COLUMN max_plays int CHECK (max_plays IS NULL OR max_plays > 0),
  ADD COLUMN rules_text text NOT NULL DEFAULT '';
