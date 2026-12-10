# Poptey Brunch — Agent de recherche d'emplacements

Agent IA (Claude) qui parcourt les sites d'annonces français pour trouver des
**restaurants, cafés et locaux commerciaux à céder, à vendre ou à louer**, puis indique
pour chaque local **lequel des deux concepts y implanter : Poptey Brunch ou une
franchise Master Poulet**.

## Fonctionnement

1. **Recherche** — Claude (`claude-opus-5-5`) utilise les outils serveur `web_search`
   et `web_fetch` pour explorer Leboncoin, BureauxLocaux, CessionPME, Michel Simond,
   Geolocaux, etc., et lit le détail de chaque annonce.
2. **Extraction** — les notes sont transformées en données typées (prix, loyer,
   surface, terrasse, extraction, licence, environnement…) via les sorties structurées.
3. **Scoring** — chaque local reçoit un score sur 100 **pour chaque concept**
   (calcul Python déterministe et ajustable), et le rapport conseille le meilleur :

| Concept | Ce qui compte le plus |
|---|---|
| `poptey_brunch` | Salle assise, **terrasse**, quartier de bureaux / rue piétonne / résidentiel (week-end), 60–160 m² |
| `master_poulet` | Sans salle (emporter + livraison), **axe à très fort passage** (métro, gare, étudiants), vitrine, **extraction obligatoire**, 30–90 m² |

⚠️ Les critères Master Poulet sont des hypothèses tirées de la presse franchise
(concept sans salle, emplacements n°1). Remplacez-les par le cahier des charges
d'implantation du franchiseur (surface, emplacement, extraction, loyer max).

Les profils se modifient ou s'ajoutent dans `agent_emplacements/profils.py`.

## Installation

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
ant auth login        # ou : export ANTHROPIC_API_KEY=...
```

## Utilisation

```bash
# Compare les deux concepts à Lyon (par défaut), budget de cession 150 k€
python -m agent_emplacements --ville Lyon --budget-max 150000

# Un seul concept : Master Poulet sur deux arrondissements, location uniquement
python -m agent_emplacements --profil master_poulet \
  --ville "Paris 10e" --ville "Paris 11e" --transaction location --loyer-max 5000 \
  --precisions "proche d'une station de métro, vitrine sur rue"

# Re-noter des annonces déjà récupérées, sans appel API
python -m agent_emplacements --ville Lyon \
  --depuis-json resultats/XXXX_poptey_brunch-master_poulet_lyon.json
```

Sorties dans `resultats/` : rapport Markdown (tableau comparatif + top 5 par
concept), CSV (ouvrable dans Excel),
JSON des annonces et notes brutes de la recherche.

## Coût et limites

- Une recherche fait 25 requêtes web et 40 lectures de pages au maximum ; compter
  quelques minutes et, à titre indicatif, de l'ordre de 1 à 3 $ par recherche.
- Certains sites bloquent la lecture automatique : l'agent s'appuie alors sur les
  extraits de recherche, et le champ manquant reste vide (jamais inventé).
- Les annonces sont à vérifier auprès du vendeur / bailleur (bail, conformité ERP,
  extraction) avant toute décision.

## Tests

```bash
pip install pytest && python -m pytest -q
```
