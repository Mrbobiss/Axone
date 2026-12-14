import unittest
import numpy as np
from membrane import Protocole, simuler, solution_passive, temps_decharge


class MembraneTest(unittest.TestCase):
    def test_passive_contre_solution_exacte(self):
        for courant in (-10, 0, 10, 20):
            with self.subTest(courant=courant):
                p = Protocole(courant)
                trace = simuler(p, "pas")
                attendu = solution_passive(p, trace["t_ms"])
                self.assertLess(float(np.max(np.abs(trace["v_mv"] - attendu))), 0.02)
                self.assertAlmostEqual(trace["t_ms"][-1], p.fin_ms, places=6)
                self.assertAlmostEqual(trace["i_na"][800] * 1000, courant)

    def test_controles_hh(self):
        p = Protocole(100)
        actif = simuler(p, "hh")
        for courant, sodium, doit_decharger in [(100, 120, True), (100, 0, False), (0, 120, False)]:
            with self.subTest(courant=courant, sodium=sodium):
                trace = simuler(Protocole(courant), "hh", sodium=sodium)
                pics = temps_decharge(trace["t_ms"], trace["v_mv"], p.debut_ms, p.duree_ms)
                self.assertEqual(bool(pics), doit_decharger)
        for porte in ("m", "h", "n"):
            self.assertTrue(np.all((actif[porte] >= 0) & (actif[porte] <= 1)))
        self.assertLess(actif["ina_ma_cm2"].min(), 0)
        self.assertGreater(actif["ik_ma_cm2"].max(), 0)
