"""Passages EEG, identité de source et édition concurrente des brouillons."""
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from starlette.requests import Request

import carnet_local
import observations_eeg as carnet


class ObservationTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        contexts = ExitStack()
        self.addCleanup(contexts.close)
        contexts.enter_context(patch.object(carnet_local, "DOSSIER", Path(work.name)))
        self.manifest = dict(id="demo", titre="Synthétique", participant="Fictif", sha256="a"*64,
                             description_sha256="b"*64, premier=100, n=5, fs=200,
                             canaux=["Fz","Cz"], evenements=[dict(sample=4,code=7)])
        contexts.enter_context(patch.object(carnet, "manifeste", return_value=self.manifest))
        self.req = Request({"type":"http","headers":[(b"origin",b"http://localhost"),(b"host",b"localhost")]})
        self.n = carnet.Observation(id=uuid4(), source="demo", sha256="a"*64,
            description_sha256="b"*64, debut=4, fin=5, evenement=0, texte="Dernier point",
            vue=dict(mode="individuel", voies=[1], sonde=1, debut_vue=0, echelle=100,
                     duree=2, gain=25, centrer=True))

    def test_derniere_mesure_relecture_et_revision(self):
        for _ in range(2):
            carnet.enregistrer(self.n, self.req)
        self.assertEqual(len(carnet.liste()), 1)
        self.assertEqual(carnet.detail(self.n.id)["fin"], 5)
        d = carnet.Brouillon(revision=0, titre="Hypothèse", portee="evenement", canaux=[])
        carnet.sauvegarder(self.n.id, d, self.req)
        self.assertEqual(carnet.detail(self.n.id)["brouillon"]["canaux"], [])
        self.assertEqual(carnet.detail(self.n.id)["vue"]["voies"], [1])
        with self.assertRaises(HTTPException) as e:
            carnet.sauvegarder(self.n.id, d, self.req)
        self.assertEqual(e.exception.status_code,409)

    def test_versions_bornes_et_absence_de_marqueur(self):
        for patch_data in [dict(sha256="c"*64),dict(fin=6),dict(debut=5),dict(evenement=-1)]:
            with self.subTest(patch_data=patch_data), self.assertRaises(HTTPException):
                carnet.enregistrer(self.n.model_copy(update=patch_data), self.req)
        carnet.enregistrer(self.n.model_copy(update=dict(evenement=None)), self.req)
        with self.assertRaises(HTTPException):
            carnet.sauvegarder(self.n.id, carnet.Brouillon(revision=0,titre="Copie",
                portee="evenement",canaux=[0]), self.req)
