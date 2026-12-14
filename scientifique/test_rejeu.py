"""Les modèles ouverts par le sélecteur doivent retrouver les traces archivées."""
import json
import unittest

import numpy as np

from experience3d import Experience, SOURCE
from modeles_laboratoire import construire, ROOT


def simuler(modele, courant, duree, delai, apres, params=None, surface=1000):
    cellule = construire(modele, None, SOURCE, surface)
    exp = Experience(cellule, modele, params)
    m = exp.reset(pa=courant, duree=duree, delai=delai, apres=apres)
    blocs = [np.array([m["volts"]], dtype="<f4")]
    while exp.frame < exp.fin:
        bloc = np.frombuffer(exp.avancer(32), dtype="<f4").reshape(-1,len(cellule.segments))
        blocs.append(bloc)
    return np.concatenate(blocs)


class RejeuTest(unittest.TestCase):
    def test_sondes_de_la_reference_git(self):
        ref = json.loads((ROOT/"app/temoin-dendrites.json").read_text())
        v = simuler("passif-initial",20,35,10,35)
        for signal in ref["series"]:
            np.testing.assert_array_equal(v[:,signal["site"]],signal["mv"])

    def test_reference_calibree_et_sag(self):
        for essai, courant in ((23,-30),(19,-110)):
            with self.subTest(essai=essai), np.load(ROOT/f"validation-passive/resultats/essai-{essai}.npz") as f:
                v = simuler("passif-calibre",courant,1000,100,100)
                np.testing.assert_allclose(v[:,0],f["delta_calibre_mv"][::2]-65,rtol=0,atol=5e-6)

    def test_ateliers_a_un_compartiment(self):
        protocoles = [("passif","atelier-pas",10,{}),("double","atelier-pas",20,{}),
                      ("actif","atelier-hh",100,{}),("sans_na","atelier-hh",100,{"sodium":0}),
                      ("temoin","atelier-hh",0,{}),("comparaison","atelier-hh",110,{})]
        with np.load(ROOT/"scientifique/sorties/traces.npz") as f:
            for nom,modele,pa,params in protocoles:
                with self.subTest(nom=nom):
                    protocole = (1000,100,100) if nom=="comparaison" else (50,10,40)
                    v = simuler(modele,pa,*protocole,params=params,surface=1600 if nom=="comparaison" else 1000)
                    np.testing.assert_allclose(v[:,0],f[nom+"_v_mv"][::10],rtol=0,atol=1e-5)
