# Poptey Brunch — Agent de recherche d'emplacements

Agent IA (Claude) qui parcourt les sites d'annonces français pour trouver des
**restaurants, cafés et locaux commerciaux à céder, à vendre ou à louer**, puis les
**classe selon le type de commerce** que l'on veut y implanter.

## Fonctionnement

1. **Recherche** — Claude (`claude-opus-5-5`) utilise les outils serveur `web_search`
   et `web_fetch` pour explorer Leboncoin, BureauxLocaux, CessionPME, Michel Simond,
   Geolocaux, etc., et lit le détail de chaque annonce.
2. **Extraction** — les notes sont transformées en données typées (prix, loyer,
   surface, terrasse, extraction, licence, environnement…) via les sorties structurées.
3. **Scoring** — un score sur 100, calculé en Python (déterministe, ajustable), selon
   le profil choisi :

| Profil | Ce qui compte le plus |
|---|---|
| `brunch_cafe` | Emplacement bureaux / rue piétonne, **terrasse**, 50–150 m², loyer |
| `restauration_rapide` | Flux (métro, gare, écoles), **extraction obligatoire**, 40–120 m² |

Les profils se modifient ou s'ajoutent dans `agent_emplacements/profils.py`.

## Installation

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
ant auth login        # ou : export ANTHROPIC_API_KEY=...
```

## Utilisation

```bash
# Brunch à Lyon, achat ou location, budget de cession 150 k€
python -m agent_emplacements --profil brunch_cafe --ville Lyon --budget-max 150000

# Restauration rapide sur plusieurs arrondissements, location uniquement
python -m agent_emplacements --profil restauration_rapide \
  --ville "Paris 10e" --ville "Paris 11e" --transaction location --loyer-max 5000 \
  --precisions "proche d'une station de métro, vitrine sur rue"

# Re-noter des annonces déjà récupérées, sans appel API
python -m agent_emplacements --profil restauration_rapide --ville Lyon \
  --depuis-json resultats/XXXX_brunch_cafe_lyon.json
```

Sorties dans `resultats/` : rapport Markdown classé, CSV (ouvrable dans Excel),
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
