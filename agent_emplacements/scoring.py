"""Scoring déterministe des annonces selon un profil de commerce."""

from __future__ import annotations

from dataclasses import dataclass

from .modeles import Annonce
from .profils import Profil


@dataclass
class AnnonceNotee:
    annonce: Annonce
    profil_cle: str
    score: float  # 0-100
    detail: dict[str, float]  # critère -> note 0-1
    eliminatoire: str | None = None


def _note_surface(surface: float | None, profil: Profil) -> float:
    if surface is None:
        return 0.4
    mini, maxi = profil.surface_ideale_m2
    if mini <= surface <= maxi:
        return 1.0
    ecart = (mini - surface) / mini if surface < mini else (surface - maxi) / maxi
    return max(0.0, 1.0 - ecart)


def _note_loyer(annonce: Annonce, profil: Profil) -> float:
    if annonce.loyer_mensuel_eur is None:
        return 0.4
    if not annonce.surface_m2:
        return 0.5
    loyer_m2 = annonce.loyer_mensuel_eur / annonce.surface_m2
    return max(0.0, min(1.0, 1.0 - loyer_m2 / profil.loyer_max_m2_mois))


def _note_prix(annonce: Annonce, budget_max: float | None) -> float:
    if annonce.prix_eur is None:
        # Location pure sans droit d'entrée : bon signe pour la trésorerie.
        return 0.7 if annonce.transaction == "location" else 0.4
    if budget_max is None:
        return 0.5
    if annonce.prix_eur > budget_max:
        return 0.0
    return 1.0 - 0.5 * (annonce.prix_eur / budget_max)


def _note_emplacement(annonce: Annonce, profil: Profil) -> float:
    valeurs = sorted(
        (profil.atouts_emplacement.get(tag, 0.0) for tag in annonce.environnement),
        reverse=True,
    )
    if not valeurs:
        return 0.3
    # Le meilleur atout compte le plus, les suivants apportent un bonus dégressif.
    note = valeurs[0] + 0.25 * sum(valeurs[1:3])
    return min(1.0, note)


def _note_booleen(valeur: bool | None) -> float:
    return {True: 1.0, False: 0.0, None: 0.4}[valeur]


def _note_completude(annonce: Annonce) -> float:
    champs = [
        annonce.surface_m2,
        annonce.loyer_mensuel_eur or annonce.prix_eur,
        annonce.terrasse,
        annonce.extraction,
        annonce.quartier_ou_adresse,
    ]
    return sum(c is not None for c in champs) / len(champs)


def noter(annonce: Annonce, profil: Profil, budget_max: float | None = None) -> AnnonceNotee:
    detail = {
        "emplacement": _note_emplacement(annonce, profil),
        "terrasse": _note_booleen(annonce.terrasse),
        "extraction": _note_booleen(annonce.extraction),
        "surface": _note_surface(annonce.surface_m2, profil),
        "loyer": _note_loyer(annonce, profil),
        "prix": _note_prix(annonce, budget_max),
        "completude": _note_completude(annonce),
    }
    score = 100 * sum(profil.poids.get(k, 0) * v for k, v in detail.items())

    eliminatoire = None
    if profil.extraction_obligatoire and annonce.extraction is False:
        eliminatoire = "pas d'extraction"
    elif budget_max is not None and annonce.prix_eur is not None and annonce.prix_eur > budget_max:
        eliminatoire = "au-dessus du budget"
    if eliminatoire:
        score *= 0.3

    return AnnonceNotee(annonce, profil.cle, round(score, 1), detail, eliminatoire)


def classer(
    annonces: list[Annonce], profil: Profil, budget_max: float | None = None
) -> list[AnnonceNotee]:
    vues: set[str] = set()
    uniques = []
    for a in annonces:
        cle = a.url.split("?")[0].rstrip("/")
        if cle not in vues:
            vues.add(cle)
            uniques.append(a)
    return sorted((noter(a, profil, budget_max) for a in uniques), key=lambda n: n.score, reverse=True)


@dataclass
class Comparaison:
    annonce: Annonce
    notes: dict[str, AnnonceNotee]  # clé de profil -> note

    @property
    def meilleur(self) -> AnnonceNotee:
        return max(self.notes.values(), key=lambda n: n.score)


def comparer(
    annonces: list[Annonce], profils: list[Profil], budget_max: float | None = None
) -> list[Comparaison]:
    """Note chaque annonce pour chaque concept et classe par meilleur score."""
    uniques = [n.annonce for n in classer(annonces, profils[0], budget_max)]
    comps = [
        Comparaison(a, {p.cle: noter(a, p, budget_max) for p in profils}) for a in uniques
    ]
    return sorted(comps, key=lambda c: c.meilleur.score, reverse=True)
