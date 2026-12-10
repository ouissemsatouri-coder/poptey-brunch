from agent_emplacements.modeles import Annonce
from agent_emplacements.profils import PROFILS
from agent_emplacements.scoring import classer, noter


def _annonce(**kw):
    base = dict(titre="Local", url="https://ex.fr/1", source="ex.fr", transaction="location", ville="Lyon")
    base.update(kw)
    return Annonce(**base)


def test_brunch_prefere_terrasse_et_bureaux():
    p = PROFILS["brunch_cafe"]
    bon = _annonce(url="https://ex.fr/a", surface_m2=90, loyer_mensuel_eur=2500, terrasse=True,
                   environnement=["bureaux", "metro_tram"])
    moyen = _annonce(url="https://ex.fr/b", surface_m2=300, loyer_mensuel_eur=12000, terrasse=False,
                     environnement=["zone_commerciale"])
    classes = classer([moyen, bon], p)
    assert classes[0].annonce.url == "https://ex.fr/a"
    assert 0 <= classes[1].score < classes[0].score <= 100


def test_rapide_penalise_sans_extraction():
    p = PROFILS["restauration_rapide"]
    n = noter(_annonce(extraction=False, environnement=["gare"]), p)
    assert n.eliminatoire == "pas d'extraction"


def test_budget_et_doublons():
    p = PROFILS["brunch_cafe"]
    a = _annonce(url="https://ex.fr/x?utm=1", transaction="cession_fonds", prix_eur=300000)
    b = _annonce(url="https://ex.fr/x", transaction="cession_fonds", prix_eur=300000)
    res = classer([a, b], p, budget_max=200000)
    assert len(res) == 1 and res[0].eliminatoire == "au-dessus du budget"
