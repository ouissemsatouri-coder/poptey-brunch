"""Profils de commerce et leurs critères de scoring.

Chaque profil pondère des critères notés de 0 à 1. Le score final est sur 100.
Ajouter un profil = ajouter une entrée dans PROFILS.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Profil:
    cle: str
    nom: str
    description: str
    surface_ideale_m2: tuple[float, float]
    loyer_max_m2_mois: float  # au-delà, le critère loyer tombe à 0
    poids: dict[str, float]
    atouts_emplacement: dict[str, float]  # tag d'environnement -> importance (0-1)
    extraction_obligatoire: bool = False
    mots_cles_recherche: list[str] = field(default_factory=list)


PROFILS: dict[str, Profil] = {
    "poptey_brunch": Profil(
        cle="poptey_brunch",
        nom="Poptey Brunch",
        description=(
            "Restaurant de brunch avec salle assise, ouvert matin et midi (et week-end) : "
            "clientèle bureaux, étudiants et familles le week-end, terrasse très recherchée, "
            "cuisine légère (extraction souhaitable mais pas indispensable)."
        ),
        surface_ideale_m2=(60, 160),
        loyer_max_m2_mois=60,
        poids={
            "emplacement": 0.30,
            "terrasse": 0.20,
            "surface": 0.15,
            "loyer": 0.15,
            "prix": 0.10,
            "extraction": 0.05,
            "completude": 0.05,
        },
        atouts_emplacement={
            "bureaux": 1.0,
            "rue_pietonne": 0.9,
            "centre_ville": 0.8,
            "residentiel": 0.6,  # familles le week-end
            "ecoles_universite": 0.6,
            "metro_tram": 0.6,
            "touristique": 0.6,
            "vitrine": 0.5,
            "angle_de_rue": 0.5,
            "axe_passant": 0.5,
            "gare": 0.3,
            "zone_commerciale": 0.2,
        },
        mots_cles_recherche=["café", "salon de thé", "brunch", "coffee shop", "restaurant", "crêperie"],
    ),
    "master_poulet": Profil(
        cle="master_poulet",
        nom="Master Poulet (franchise)",
        description=(
            "Franchise de poulet (restauration rapide) sans salle : vente à emporter et "
            "livraison, implantée sur des axes à très fort passage (centre-ville, rues "
            "commerçantes, gares, pôles étudiants). Petit local avec vitrine, extraction "
            "indispensable pour la friture, ouverture tard le soir."
        ),
        surface_ideale_m2=(30, 90),
        loyer_max_m2_mois=90,  # petites surfaces n°1 : loyer au m² plus élevé accepté
        poids={
            "emplacement": 0.40,
            "extraction": 0.25,
            "loyer": 0.12,
            "surface": 0.10,
            "prix": 0.08,
            "completude": 0.05,
            "terrasse": 0.0,  # pas de salle : la terrasse n'apporte rien
        },
        atouts_emplacement={
            "axe_passant": 1.0,
            "metro_tram": 1.0,
            "gare": 1.0,
            "ecoles_universite": 0.9,
            "centre_ville": 0.9,
            "rue_pietonne": 0.8,
            "vitrine": 0.7,
            "angle_de_rue": 0.7,
            "zone_commerciale": 0.6,
            "touristique": 0.5,
            "residentiel": 0.4,  # zone de livraison
            "bureaux": 0.4,
        },
        extraction_obligatoire=True,
        mots_cles_recherche=[
            "restauration rapide", "snack", "fast food", "kebab", "sandwicherie",
            "pizzeria", "local avec extraction", "droit au bail",
        ],
    ),
}
