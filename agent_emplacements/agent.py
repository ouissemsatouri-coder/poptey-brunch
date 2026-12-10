"""Agent Claude : recherche web des annonces puis extraction structurée.

Étape 1 - Recherche : Claude utilise les outils serveur web_search / web_fetch
           pour parcourir les sites d'annonces et prend des notes détaillées.
Étape 2 - Extraction : les notes sont converties en annonces typées (Pydantic)
           via les sorties structurées.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass

import anthropic

from .modeles import Annonce, ResultatRecherche
from .profils import Profil

MODELE = "claude-opus-5-5"
BETA_FALLBACK = "server-side-fallback-2026-07-01"
MAX_REPRISES = 8  # reprises après pause_turn (boucle serveur des outils web)

SOURCES_FR = [
    "leboncoin.fr (rubrique Bureaux & Commerces)",
    "bureauxlocaux.com",
    "cessionpme.com",
    "fonds-de-commerce.com / transac-commerces",
    "michel-simond.fr",
    "commerce-immo / geolocaux.com",
    "seloger-bureaux-commerces.com",
    "les sites des CCI (transmission d'entreprises)",
]

SYSTEME_RECHERCHE = """\
Tu es un chasseur d'emplacements pour la restauration en France. Tu cherches des \
restaurants, cafés ou locaux commerciaux à céder (fonds de commerce, droit au bail), \
à vendre (murs) ou à louer, pour y implanter un ou plusieurs concepts précis. \
Quand plusieurs concepts sont donnés, cherche des locaux adaptés à chacun d'eux \
(leurs besoins en surface, salle et extraction diffèrent).

Méthode :
- Lance plusieurs recherches variées (types de bien, quartiers, synonymes) sur les \
sites d'annonces français, puis ouvre les pages d'annonces avec web_fetch pour lire \
les détails : prix, loyer, surface, terrasse, extraction, licence, adresse, \
environnement (bureaux, métro, écoles, rue piétonne…).
- Ne garde que des annonces réelles et actuelles, avec leur URL exacte. N'invente \
jamais une annonce ni un chiffre : si une info manque, écris « non précisé ».
- Écarte les annonces manifestement expirées ou hors zone.

Rends ensuite un compte rendu : pour chaque annonce retenue, un bloc avec l'URL et \
toutes les informations trouvées, puis tes observations sur l'adéquation au concept."""

SYSTEME_EXTRACTION = """\
Tu convertis des notes de recherche immobilière en données structurées. Reprends \
uniquement ce qui figure dans les notes ; laisse à null tout champ non précisé. \
Une annonce sans URL n'est pas retenue."""


@dataclass
class Criteres:
    profils: list[Profil]
    villes: list[str]
    transactions: list[str]  # "achat", "location"
    budget_max: float | None = None
    loyer_max: float | None = None
    surface_min: float | None = None
    nb_annonces: int = 15
    precisions: str = ""


def _consigne(c: Criteres) -> str:
    lignes = ["Concept(s) à implanter :"]
    for p in c.profils:
        lignes += [
            f"- {p.nom} : {p.description}",
            f"  Surface idéale {p.surface_ideale_m2[0]:.0f} à {p.surface_ideale_m2[1]:.0f} m²"
            + (" ; extraction aux normes indispensable." if p.extraction_obligatoire else "."),
            f"  Mots-clés utiles : {', '.join(p.mots_cles_recherche)}",
        ]
    lignes += [
        f"Zone(s) : {', '.join(c.villes)}",
        f"Types de transaction acceptés : {', '.join(c.transactions)}",
    ]
    if c.surface_min:
        lignes.append(f"Surface minimale : {c.surface_min:.0f} m²")
    if c.budget_max:
        lignes.append(f"Budget maximum (prix de cession / achat) : {c.budget_max:,.0f} €")
    if c.loyer_max:
        lignes.append(f"Loyer mensuel maximum : {c.loyer_max:,.0f} €")
    lignes += [
        f"Sources à privilégier : {'; '.join(SOURCES_FR)}",
        f"Objectif : au moins {c.nb_annonces} annonces pertinentes et vérifiées.",
    ]
    if c.precisions:
        lignes.append(f"Précisions du porteur de projet : {c.precisions}")
    return "\n".join(lignes)


def _log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def rechercher(client: anthropic.Anthropic, c: Criteres) -> str:
    """Étape 1 : recherche web autonome. Renvoie les notes de Claude."""
    ville = c.villes[0] if len(c.villes) == 1 else None
    localisation = {"type": "approximate", "country": "FR", "timezone": "Europe/Paris"}
    if ville:
        localisation["city"] = ville
    outils = [
        {
            "type": "web_search_20260318",
            "name": "web_search",
            "max_uses": 25,
            "user_location": localisation,
        },
        {"type": "web_fetch_20260318", "name": "web_fetch", "max_uses": 40},
    ]
    messages: list = [{"role": "user", "content": _consigne(c)}]
    conteneur: str | None = None
    textes: list[str] = []

    for tour in range(MAX_REPRISES + 1):
        params = dict(
            model=MODELE,
            max_tokens=64000,
            system=SYSTEME_RECHERCHE,
            tools=outils,
            messages=messages,
            output_config={"effort": "high"},
            betas=[BETA_FALLBACK],
            fallbacks="default",
        )
        if conteneur:
            params["container"] = conteneur
        with client.beta.messages.stream(**params) as flux:
            for evt in flux:
                if evt.type == "content_block_start" and evt.content_block.type == "server_tool_use":
                    entree = evt.content_block.input or {}
                    _log(f"  · {evt.content_block.name} {entree.get('query') or entree.get('url') or ''}")
            reponse = flux.get_final_message()

        textes += [b.text for b in reponse.content if b.type == "text"]
        if getattr(reponse, "container", None):
            conteneur = reponse.container.id
        if reponse.stop_reason == "pause_turn":
            _log(f"  (reprise {tour + 1}/{MAX_REPRISES})")
            messages.append({"role": "assistant", "content": reponse.content})
            continue
        if reponse.stop_reason == "refusal":
            raise RuntimeError("La recherche a été refusée par le modèle.")
        if reponse.stop_reason == "max_tokens":
            _log("  ! réponse tronquée (max_tokens) : les notes peuvent être incomplètes")
        break
    else:
        _log("  ! nombre maximal de reprises atteint : notes partielles")

    # Les notes = tout le texte produit sur l'ensemble des tours.
    return "\n".join(textes).strip()


def extraire(client: anthropic.Anthropic, notes: str) -> list[Annonce]:
    """Étape 2 : notes libres -> annonces structurées."""
    reponse = client.beta.messages.parse(
        model=MODELE,
        max_tokens=32000,
        system=SYSTEME_EXTRACTION,
        messages=[{"role": "user", "content": f"<notes>\n{notes}\n</notes>"}],
        output_format=ResultatRecherche,
        output_config={"effort": "low"},
        betas=[BETA_FALLBACK],
        fallbacks="default",
    )
    if reponse.stop_reason == "refusal" or reponse.parsed_output is None:
        raise RuntimeError(f"Extraction impossible (stop_reason={reponse.stop_reason}).")
    return [a for a in reponse.parsed_output.annonces if a.url.startswith("http")]
