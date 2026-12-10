"""CLI : python -m agent_emplacements --ville Lyon  (compare Poptey Brunch et Master Poulet)"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

import anthropic

from .agent import Criteres, extraire, rechercher
from .modeles import Annonce
from .profils import PROFILS
from .rapport import ecrire_csv, ecrire_markdown
from .scoring import comparer


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="agent_emplacements",
        description="Trouve et classe des restaurants à vendre ou à louer en France.",
    )
    p.add_argument("--profil", choices=sorted(PROFILS), action="append",
                   help="Concept(s) à implanter (répétable). Par défaut : tous, comparés.")
    p.add_argument("--ville", action="append", required=True,
                   help="Ville ou arrondissement (répétable : --ville 'Paris 11e' --ville 'Paris 3e')")
    p.add_argument("--transaction", choices=["achat", "location"], action="append",
                   help="Par défaut : achat et location")
    p.add_argument("--budget-max", type=float, help="Prix de cession / achat max (€)")
    p.add_argument("--loyer-max", type=float, help="Loyer mensuel max (€)")
    p.add_argument("--surface-min", type=float, help="Surface minimale (m²)")
    p.add_argument("--nb", type=int, default=15, help="Nombre d'annonces visé")
    p.add_argument("--precisions", default="", help="Consignes libres pour l'agent")
    p.add_argument("--sortie", type=Path, default=Path("resultats"))
    p.add_argument("--depuis-json", type=Path,
                   help="Re-noter des annonces déjà extraites (sans appel API)")
    args = p.parse_args(argv)

    criteres = Criteres(
        profils=[PROFILS[k] for k in (args.profil or PROFILS)],
        villes=args.ville,
        transactions=args.transaction or ["achat", "location"],
        budget_max=args.budget_max,
        loyer_max=args.loyer_max,
        surface_min=args.surface_min,
        nb_annonces=args.nb,
        precisions=args.precisions,
    )

    args.sortie.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", "-".join(args.ville).lower()).strip("-")
    concepts = "-".join(p.cle for p in criteres.profils)
    base = args.sortie / f"{datetime.now():%Y%m%d-%H%M}_{concepts}_{slug}"

    if args.depuis_json:
        annonces = [Annonce.model_validate(d) for d in json.loads(args.depuis_json.read_text())]
    else:
        client = anthropic.Anthropic()
        print(f"🔎 Recherche ({' / '.join(p.nom for p in criteres.profils)}, {', '.join(args.ville)})…", file=sys.stderr)
        notes = rechercher(client, criteres)
        base.with_suffix(".notes.md").write_text(notes, encoding="utf-8")
        print("🧾 Extraction des annonces…", file=sys.stderr)
        annonces = extraire(client, notes)
        base.with_suffix(".json").write_text(
            json.dumps([a.model_dump() for a in annonces], ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    comps = comparer(annonces, criteres.profils, criteres.budget_max)
    if not comps:
        print("Aucune annonce exploitable trouvée.", file=sys.stderr)
        return 1
    ecrire_markdown(comps, criteres, base.with_suffix(".md"))
    ecrire_csv(comps, criteres, base.with_suffix(".csv"))

    for p in criteres.profils:
        top = sorted(comps, key=lambda x: x.notes[p.cle].score, reverse=True)[:3]
        print(f"\n🏆 Top {len(top)} {p.nom} :")
        for i, comp in enumerate(top, 1):
            a = comp.annonce
            print(f"  {i}. [{comp.notes[p.cle].score:.0f}] {a.titre} — {a.ville}\n     {a.url}")
    print(f"\nRapport : {base.with_suffix('.md')}\nCSV     : {base.with_suffix('.csv')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
