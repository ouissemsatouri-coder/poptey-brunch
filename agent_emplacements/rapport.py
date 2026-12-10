"""Export des résultats : rapport Markdown + CSV."""

from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

from .agent import Criteres
from .scoring import AnnonceNotee

LIBELLES_TRANSACTION = {
    "cession_fonds": "Cession de fonds",
    "droit_au_bail": "Droit au bail",
    "location": "Location",
    "vente_murs": "Vente des murs",
    "inconnu": "?",
}


def _eur(v: float | None) -> str:
    return "—" if v is None else f"{v:,.0f} €".replace(",", " ")


def _oui_non(v: bool | None) -> str:
    return {True: "oui", False: "non", None: "?"}[v]


def ecrire_markdown(notees: list[AnnonceNotee], c: Criteres, chemin: Path) -> None:
    l = [
        f"# Emplacements {c.profil.nom} — {', '.join(c.villes)}",
        "",
        f"_Recherche du {date.today():%d/%m/%Y} · {len(notees)} annonces · "
        f"transactions : {', '.join(c.transactions)}"
        + (f" · budget max {_eur(c.budget_max)}" if c.budget_max else "")
        + "_",
        "",
        "| # | Score | Annonce | Ville | Type | Prix | Loyer/mois | Surface | Terrasse | Extraction |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for i, n in enumerate(notees, 1):
        a = n.annonce
        score = f"{n.score:.0f}" + (" ⚠" if n.eliminatoire else "")
        l.append(
            f"| {i} | {score} | [{a.titre}]({a.url}) | {a.ville} | "
            f"{LIBELLES_TRANSACTION[a.transaction]} | {_eur(a.prix_eur)} | "
            f"{_eur(a.loyer_mensuel_eur)} | {f'{a.surface_m2:.0f} m²' if a.surface_m2 else '—'} | "
            f"{_oui_non(a.terrasse)} | {_oui_non(a.extraction)} |"
        )
    l += ["", "## Détail des meilleures annonces", ""]
    for i, n in enumerate(notees[:10], 1):
        a = n.annonce
        l += [
            f"### {i}. {a.titre} — {n.score:.0f}/100",
            f"- Source : [{a.source}]({a.url})",
            f"- Adresse / quartier : {a.quartier_ou_adresse or '—'} ({a.code_postal or a.ville})",
            f"- Activité actuelle : {a.activite_actuelle or '—'} · Licence : {a.licence or '—'}",
            f"- Environnement : {', '.join(a.environnement) or '—'}",
        ]
        if a.points_forts:
            l.append(f"- ✅ {'; '.join(a.points_forts)}")
        if a.points_faibles:
            l.append(f"- ⚠️ {'; '.join(a.points_faibles)}")
        if n.eliminatoire:
            l.append(f"- ❌ Critère éliminatoire : {n.eliminatoire}")
        l.append(
            "- Notes : " + ", ".join(f"{k} {v:.1f}" for k, v in n.detail.items())
        )
        l.append("")
    l.append(
        "> Les informations proviennent des annonces en ligne : vérifiez-les auprès du "
        "vendeur / bailleur avant toute décision (bail, conformité, ERP, extraction)."
    )
    chemin.write_text("\n".join(l), encoding="utf-8")


def ecrire_csv(notees: list[AnnonceNotee], chemin: Path) -> None:
    champs = ["score", "eliminatoire"] + list(notees[0].annonce.model_fields) if notees else []
    with chemin.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=champs, delimiter=";")
        w.writeheader()
        for n in notees:
            ligne = n.annonce.model_dump()
            for k in ("environnement", "points_forts", "points_faibles"):
                ligne[k] = " | ".join(ligne[k])
            w.writerow({"score": n.score, "eliminatoire": n.eliminatoire or "", **ligne})
