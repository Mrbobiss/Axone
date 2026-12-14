"""Invariants des fenêtres, de la réserve et des résultats EEG livrés."""
import io
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

import eeg_protocole as protocole
import eeg_reserve as reserve
import eeg_service as service


class AtelierEEGTest(unittest.TestCase):
    def test_une_copie_ne_change_qu_un_facteur(self):
        manifest = {"id":"source", "canaux":["G","D"], "questions":{"vision":{}}}
        cfg = dict(source="source", hypothese="Distinguer les deux côtés.", fenetre=[0,500],
                   canaux=[0,1], question="vision", temoin=True)
        with patch.object(protocole,"manifeste",return_value=manifest):
            change = dict(cfg, fenetre=[100,300])
            self.assertEqual(protocole.valider(change,cfg)["fenetre"],[100,300])
            with self.assertRaisesRegex(ValueError,"seul facteur"):
                protocole.valider(dict(change,canaux=[0]),cfg)
            with self.assertRaisesRegex(ValueError,"hypothèse"):
                protocole.valider(dict(cfg,hypothese=""))

    def test_reserve_exclut_acquisition_et_participant_connus(self):
        with tempfile.TemporaryDirectory() as work:
            root=Path(work)
            sources=root/"sources"
            (sources/"premier").mkdir(parents=True)
            with (patch.object(reserve,"RESERVE",root/"reserve"),
                  patch.object(reserve,"SOURCES",sources), patch.object(service,"STORE",root)):
                r=reserve.deposer(io.BytesIO(b"reserve"),"a.set","P02","Etude B")
                service.write(sources/"premier"/"manifest.json",{"participant":"P01","sha256":"abc"})
                with self.assertRaisesRegex(ValueError,"déjà utilisé"):
                    reserve.deposer(io.BytesIO(b"different"),"b.set","p01","Etude A")
                service.write(sources/"premier"/"manifest.json",{"participant":"P01","sha256":r["sha256"]})
                with self.assertRaisesRegex(ValueError,"déjà utilisé"):
                    reserve.deposer(io.BytesIO(b"reserve"),"b.set","P03","Etude C")
                self.assertEqual(len(list((root/"reserve").glob("*/fiche.json"))),1)

    def test_plis_matrices_et_filiation_des_exemples(self):
        for path in service.EXEMPLES.glob("*.json"):
            r=service.read(path)
            rows=r["predictions"]
            self.assertEqual(len(rows),len({p["sample"] for p in rows}))
            self.assertEqual(len(r["carte"]),len(r["config"]["canaux"]))
            self.assertTrue(all(len(row)==len(r["bins"]) for row in r["carte"]))
            if r["parent"]:
                parent=service.read(service.EXEMPLES/(r["parent"]+".json"))
                self.assertEqual(sum(r["config"][k]!=parent["config"][k] for k in protocole.FACTEURS),1)
                self.assertEqual(r["bornes"],parent["bornes"])
            for p in rows:
                a,b=r["bornes"][p["lot"]:p["lot"]+2]
                self.assertTrue(a<=p["lo"]<p["hi"]<=b)
            for k,score in r["scores"].items():
                target="vrai" if k.startswith("observe") else "etiquette_permutee"
                matrix=[[sum(p[target]==a and p[k]==b for p in rows) for b in r["codes"]] for a in r["codes"]]
                self.assertEqual(matrix,score["confusion"])
                self.assertAlmostEqual(sum(row[i]/sum(row) for i,row in enumerate(matrix))/len(matrix),score["equilibre"])
                for j,v in enumerate(score["accuracies"]):
                    held=[p for p in rows if p["lot"]==j]
                    self.assertAlmostEqual(sum(p[k]==p[target] for p in held)/len(held),v)
                    self.assertEqual(Counter(p["vrai"] for p in held),Counter(p[target] for p in held))
