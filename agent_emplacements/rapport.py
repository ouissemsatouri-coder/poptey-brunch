"""Export des résultats : rapport Markdown + CSV, avec un score par concept."""

from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

from .agent import Criteres
from .scoring import Comparaison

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


def _score(n) -> str:
    return f"{n.score:.0f}" + (" ⚠" if n.eliminatoire else "")


def ecrire_markdown(comps: list[Comparaison], c: Criteres, chemin: Path) -> None:
    profils = c.profils
    noms = {p.cle: p.nom for p in profils}
    multi = len(profils) > 1
    entete_scores = " | ".join(f"Score {p.nom}" for p in profils)
    l = [
        f"# Emplacements {' / '.join(noms.values())} — {', '.join(c.villes)}",
        "",
        f"_Recherche du {date.today():%d/%m/%Y} · {len(comps)} annonces · "
        f"transactions : {', '.join(c.transactions)}"
        + (f" · budget max {_eur(c.budget_max)}" if c.budget_max else "")
        + "_",
        "",
        f"| # | {entete_scores} |" + (" Concept conseillé |" if multi else "")
        + " Annonce | Ville | Type | Prix | Loyer/mois | Surface | Terrasse | Extraction |",
        "|---" * (1 + len(profils) + (1 if multi else 0) + 8) + "|",
    ]
    for i, comp in enumerate(comps, 1):
        a = comp.annonce
        scores = " | ".join(_score(comp.notes[p.cle]) for p in profils)
        conseil = f" {noms[comp.meilleur.profil_cle]} |" if multi else ""
        surface = f"{a.surface_m2:.0f} m²" if a.surface_m2 else "—"
        l.append(
            f"| {i} | {scores} |{conseil} [{a.titre}]({a.url}) | {a.ville} | "
            f"{LIBELLES_TRANSACTION[a.transaction]} | {_eur(a.prix_eur)} | "
            f"{_eur(a.loyer_mensuel_eur)} | {surface} | "
            f"{_oui_non(a.terrasse)} | {_oui_non(a.extraction)} |"
        )

    for p in profils:
        top = sorted(comps, key=lambda x: x.notes[p.cle].score, reverse=True)[:5]
        l += ["", f"## Top 5 pour {p.nom}", ""]
        for i, comp in enumerate(top, 1):
            a, n = comp.annonce, comp.notes[p.cle]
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
            l.append("- Notes : " + ", ".join(f"{k} {v:.1f}" for k, v in n.detail.items()))
            l.append("")
    l.append(
        "> Les informations proviennent des annonces en ligne : vérifiez-les auprès du "
        "vendeur / bailleur avant toute décision (bail, destination « tous commerces » ou "
        "restauration, conformité ERP, extraction). Pour la franchise, faites valider "
        "l'emplacement par le franchiseur."
    )
    chemin.write_text("\n".join(l), encoding="utf-8")


def ecrire_csv(comps: list[Comparaison], c: Criteres, chemin: Path) -> None:
    if not comps:
        return
    cols_scores = [f"score_{p.cle}" for p in c.profils]
    champs = cols_scores + ["concept_conseille", "eliminatoires"] + list(
        comps[0].annonce.model_fields
    )
    with chemin.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=champs, delimiter=";")
        w.writeheader()
        for comp in comps:
            ligne = comp.annonce.model_dump()
            for k in ("environnement", "points_forts", "points_faibles"):
                ligne[k] = " | ".join(ligne[k])
            for p in c.profils:
                ligne[f"score_{p.cle}"] = comp.notes[p.cle].score
            ligne["concept_conseille"] = comp.meilleur.profil_cle
            ligne["eliminatoires"] = " | ".join(
                f"{k}: {n.eliminatoire}" for k, n in comp.notes.items() if n.eliminatoire
            )
            w.writerow(ligne)
