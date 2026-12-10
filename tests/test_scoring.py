from agent_emplacements.modeles import Annonce
from agent_emplacements.profils import PROFILS
from agent_emplacements.scoring import classer, comparer, noter

POPTEY = PROFILS["poptey_brunch"]
POULET = PROFILS["master_poulet"]


def _annonce(**kw):
    base = dict(titre="Local", url="https://ex.fr/1", source="ex.fr", transaction="location", ville="Lyon")
    base.update(kw)
    return Annonce(**base)


def test_poptey_prefere_terrasse_et_bureaux():
    bon = _annonce(url="https://ex.fr/a", surface_m2=90, loyer_mensuel_eur=2500, terrasse=True,
                   environnement=["bureaux", "metro_tram"])
    moyen = _annonce(url="https://ex.fr/b", surface_m2=300, loyer_mensuel_eur=12000, terrasse=False,
                     environnement=["zone_commerciale"])
    classes = classer([moyen, bon], POPTEY)
    assert classes[0].annonce.url == "https://ex.fr/a"
    assert 0 <= classes[1].score < classes[0].score <= 100


def test_master_poulet_elimine_sans_extraction():
    n = noter(_annonce(extraction=False, environnement=["gare"]), POULET)
    assert n.eliminatoire == "pas d'extraction"


def test_comparaison_oriente_chaque_local_vers_le_bon_concept():
    brunch = _annonce(url="https://ex.fr/brunch", surface_m2=110, loyer_mensuel_eur=3500,
                      terrasse=True, extraction=False, environnement=["bureaux", "rue_pietonne"])
    snack = _annonce(url="https://ex.fr/snack", surface_m2=45, loyer_mensuel_eur=2200,
                     terrasse=False, extraction=True, environnement=["axe_passant", "metro_tram", "vitrine"])
    res = {c.annonce.url: c.meilleur.profil_cle for c in comparer([brunch, snack], [POPTEY, POULET])}
    assert res == {"https://ex.fr/brunch": "poptey_brunch", "https://ex.fr/snack": "master_poulet"}


def test_budget_et_doublons():
    a = _annonce(url="https://ex.fr/x?utm=1", transaction="cession_fonds", prix_eur=300000)
    b = _annonce(url="https://ex.fr/x", transaction="cession_fonds", prix_eur=300000)
    res = classer([a, b], POPTEY, budget_max=200000)
    assert len(res) == 1 and res[0].eliminatoire == "au-dessus du budget"
