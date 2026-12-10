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
    "brunch_cafe": Profil(
        cle="brunch_cafe",
        nom="Brunch / Café",
        description=(
            "Coffee shop ou brunch : flux piéton matin et midi, clientèle bureaux/étudiants, "
            "terrasse très recherchée, cuisine légère (extraction souhaitable mais pas indispensable)."
        ),
        surface_ideale_m2=(50, 150),
        loyer_max_m2_mois=60,
        poids={
            "emplacement": 0.30,
            "terrasse": 0.20,
            "surface": 0.15,
            "loyer": 0.15,
            "extraction": 0.05,
            "prix": 0.10,
            "completude": 0.05,
        },
        atouts_emplacement={
            "bureaux": 1.0,
            "rue_pietonne": 0.9,
            "centre_ville": 0.8,
            "ecoles_universite": 0.7,
            "metro_tram": 0.7,
            "touristique": 0.6,
            "vitrine": 0.5,
            "angle_de_rue": 0.5,
            "residentiel": 0.4,
            "gare": 0.4,
            "zone_commerciale": 0.2,
        },
        mots_cles_recherche=["café", "salon de thé", "brunch", "coffee shop", "restaurant"],
    ),
    "restauration_rapide": Profil(
        cle="restauration_rapide",
        nom="Restauration rapide",
        description=(
            "Snacking, burger, tacos, sandwicherie : très fort flux, proximité transports, "
            "écoles et gares, extraction indispensable pour la cuisson."
        ),
        surface_ideale_m2=(40, 120),
        loyer_max_m2_mois=70,
        poids={
            "emplacement": 0.35,
            "extraction": 0.20,
            "loyer": 0.15,
            "surface": 0.10,
            "prix": 0.10,
            "terrasse": 0.05,
            "completude": 0.05,
        },
        atouts_emplacement={
            "metro_tram": 1.0,
            "gare": 1.0,
            "ecoles_universite": 0.9,
            "centre_ville": 0.8,
            "zone_commerciale": 0.7,
            "angle_de_rue": 0.6,
            "bureaux": 0.6,
            "vitrine": 0.5,
            "rue_pietonne": 0.5,
            "touristique": 0.5,
            "residentiel": 0.3,
        },
        extraction_obligatoire=True,
        mots_cles_recherche=["restauration rapide", "snack", "fast food", "restaurant", "pizzeria"],
    ),
}
