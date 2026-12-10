"""Schémas de données : une annonce telle que Claude l'extrait des pages web."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field


class Annonce(BaseModel):
    titre: str = Field(description="Titre court de l'annonce")
    url: str = Field(description="Lien direct vers l'annonce source")
    source: str = Field(description="Site d'origine (ex. leboncoin.fr, bureauxlocaux.com)")
    transaction: Literal["cession_fonds", "droit_au_bail", "location", "vente_murs", "inconnu"]
    ville: str
    code_postal: Optional[str] = None
    quartier_ou_adresse: Optional[str] = None
    prix_eur: Optional[float] = Field(None, description="Prix de cession / vente / droit au bail en euros")
    loyer_mensuel_eur: Optional[float] = Field(None, description="Loyer mensuel HT HC en euros")
    surface_m2: Optional[float] = None
    places_assises: Optional[int] = None
    terrasse: Optional[bool] = None
    extraction: Optional[bool] = Field(None, description="Conduit d'extraction / hotte aux normes")
    licence: Optional[str] = Field(None, description="Licence débit de boissons (IV, III, restaurant, aucune)")
    activite_actuelle: Optional[str] = Field(None, description="Activité actuelle du local")
    chiffre_affaires_eur: Optional[float] = None
    environnement: list[str] = Field(
        default_factory=list,
        description=(
            "Atouts d'emplacement cités dans l'annonce, parmi : bureaux, metro_tram, gare, "
            "ecoles_universite, centre_ville, axe_passant (artère très fréquentée), zone_commerciale, touristique, rue_pietonne, "
            "residentiel, angle_de_rue, vitrine"
        ),
    )
    points_forts: list[str] = Field(default_factory=list)
    points_faibles: list[str] = Field(default_factory=list)
    date_publication: Optional[str] = None


class ResultatRecherche(BaseModel):
    annonces: list[Annonce]
