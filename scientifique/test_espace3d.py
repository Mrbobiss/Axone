import math
import unittest
from unittest.mock import patch
import numpy as np
from neuron import h

from morphologie import Cellule, lire_swc
from experience3d import Experience, SOURCE


class Espace3DTest(unittest.TestCase):
    def test_swc_et_correspondances(self):
        cell = Cellule(SOURCE.read_text())
        self.assertEqual(cell.point_count, 2620)
        regions = {i["type"] for i in cell.meta}
        self.assertEqual(regions, {1, 2, 3})
        ids = {int(p[0]) for p in cell.fragments + cell.spheres}
        self.assertEqual(ids, set(range(len(cell.segments))))
        for meta, seg in zip(cell.meta, cell.segments):
            self.assertAlmostEqual(seg.x, meta["x"])
            self.assertEqual(cell.sections[meta["section"]], seg.sec)
        for swc in ["1 1 0 0 0 1 -1\n2 3 2 0 0 1 3\n3 3 4 0 0 1 2",
                    "1 1 0 0 0 1 -1\n1 3 1 0 0 1 1"]:
            with self.assertRaises(ValueError):
                lire_swc(swc)

    def test_cable_passif_scelle(self):
        # Cylindre uniforme, extrémités scellées, solution stationnaire du câble fini.
        swc = "1 1 0 0 0 1 -1\n2 1 400 0 0 1 1"
        for maille in [10, 5]:
            cell = Cellule(swc, maille)
            exp = Experience(cell)
            self.assertTrue(all(v == -65 for v in exp.reset(pa=20,duree=100)["volts"]))
            tr = []
            for _ in range(13):
                tr.append(np.frombuffer(exp.avancer(32),dtype="<f4").reshape(-1,len(cell.segments)))
            v = np.concatenate(tr)
            self.assertTrue(np.allclose(v[30], -65, atol=1e-6))
            self.assertGreater(v[-1,0],v[-1,-1])
            rayon = 1e-4  # cm
            lam = math.sqrt(rayon / (2 * 150 * .0001))
            gain = 20e-12 * 150 * lam / (math.pi*rayon**2) * 1000
            x0 = cell.segments[0].x * .04
            for idx in [0,-1]:
                x = cell.segments[idx].x * .04
                attendu = gain * math.cosh(x0/lam) * math.cosh((.04-x)/lam) / math.sinh(.04/lam)
                self.assertAlmostEqual(v[-1,idx]+65, attendu, delta=.025)
            exp.reset(pa=0)
            self.assertTrue(np.allclose(np.frombuffer(exp.avancer(32),dtype="<f4"),-65))
            del exp, cell

    def test_stimulation_sur_dendrite_et_temps(self):
        cell = Cellule("1 1 0 0 0 5 -1\n2 3 0 100 0 1 1\n3 3 0 300 0 1 2")
        exp = Experience(cell)
        exp.reset(site=len(cell.segments)-1, pa=-20)
        exp.avancer(32)
        bloc = np.frombuffer(exp.avancer(32),dtype="<f4").reshape(32,-1)
        self.assertAlmostEqual(h.t, 16, places=7)
        self.assertLess(bloc[-1,-1],bloc[-1,0])
        self.assertAlmostEqual(bloc[-1,-1],cell.segments[-1].v,places=4)

    def test_sensibilite_numerique_sur_cellule_allen(self):
        def reponse_somatique(maille, dt):
            with patch("experience3d.DT", dt):
                cell = Cellule(SOURCE.read_text(), maille)
                exp = Experience(cell)
                exp.reset()
                trace = []
                while exp.frame < exp.fin:
                    bloc = np.frombuffer(exp.avancer(32), dtype="<f4")
                    trace.extend(bloc.reshape(-1, len(cell.segments))[:, 0])
                return np.array(trace)

        reference = reponse_somatique(10, .025)
        for maille, dt in [(10, .0125), (5, .025)]:
            with self.subTest(maille=maille, dt=dt):
                raffinee = reponse_somatique(maille, dt)
                self.assertLess(float(np.max(np.abs(reference - raffinee))), .1)
