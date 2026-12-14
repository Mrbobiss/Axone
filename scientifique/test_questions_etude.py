"""Vérifier la lecture des métadonnées uniquement sur des tables inventées."""
import unittest
from questions_etude import bilan


class QuestionsEtudeTest(unittest.TestCase):
    def analyser(self,files):
        return bilan({"fichiers":[{"path":p} for p in files]},files.__getitem__)

    def test_inheritance_et_codes_inconnus(self):
        r=self.analyser({"task-test_events.tsv":"onset\tvalue\n1\t9",
            "sub-01/eeg/sub-01_task-test_events.tsv":"onset\tvalue\n0\t1\n1\t1\n2\t255\nn/a\t2",
            "task-test_events.json":'{"value":{"Levels":{"1":"son"}}}'})
        self.assertEqual(r["total"],4)
        self.assertEqual(r["ignores"],1)
        self.assertEqual([(e["code"],e["effectif"],e["libelle"]) for e in r["marqueurs"]],[("1",2,"son"),("255",1,None)])

    def test_tache_declaree_sans_chronologie_inventee(self):
        r=self.analyser({"events.tsv":"onset\tvalue\ttrial_type\n0\t7\tvoir\n1\t7\timaginer"})
        self.assertEqual([x["libelle"] for x in r["marqueurs"]],["voir","imaginer"])
        self.assertIsNone(self.analyser({})["table"])
        r=self.analyser({"sub-01_events.tsv":"", "task-x_events.tsv":""})
        self.assertIn("priorité",r["message"])
