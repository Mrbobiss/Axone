"""Integration Tiny optionnelle sur mémoire temporaire et tensions synthétiques."""
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from atelier import calcul
import eeg_protocole
from eeg_service import write


class ComparaisonImportTest(unittest.TestCase):
    def test_tiny_sur_deux_codes_importes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            ident="acq-fictif"
            folder=root/ident;folder.mkdir()
            fs=200
            m=dict(id=ident,participant="synthétique",titre="Synthétique",sha256="test",
                description_sha256="v1",n=6400,fs=fs,canaux=["Fz","Cz","Pz"],mauvais=[],
                mm=[None,None,None],questions={},classes={"1":"10","2":"20","3":"255"},
                evenements=[dict(sample=i*fs,code=1+i%2) for i in range(1,31)],
                provenance={"catalogue":"Local"},stimuli=[],tiny=False)
            write(folder/"manifest.json",m)
            np.save(folder/"signal.npy",np.random.default_rng(32).normal(size=(m["n"],3)).astype("float32"))
            np.save(folder/"invalides.npy",np.zeros(m["n"],dtype=bool))
            cfg=dict(source=ident,hypothese="Contrôle sur tensions fictives",question="marqueurs",
                codes=[1,2],temoin=True,canaux=[0,1,2],fenetre=[0,1000],montage_standard=True,version_source="v1")
            with patch.object(eeg_protocole,"SOURCES",root),patch("atelier.etape"),patch.dict(os.environ,HF_HUB_OFFLINE="1"):
                res=calcul(dict(config=cfg,id="fictif",parent=""),time.monotonic())
            self.assertEqual(res["classes"],["10","20"])
            self.assertEqual(res["positions_estimees"],m["canaux"])
            self.assertEqual(res["remplissage"],0)
            for row in res["predictions"]:
                self.assertIn("observe_signal",row);self.assertIn("observe_tiny",row)
                a,b=res["bornes"][row["lot"]:row["lot"]+2]
                self.assertTrue(a<=row["lo"]<row["hi"]<=b)
