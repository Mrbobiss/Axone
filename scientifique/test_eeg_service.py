"""Vérifications de l'atelier optionnel depuis l'environnement NEURON."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import eeg_service as service


class ServiceEEGTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        store = patch.object(service, "STORE", Path(temp.name))
        store.start()
        self.addCleanup(store.stop)

    def test_absence_du_python_eeg(self):
        with patch.object(service, "PYTHON", service.STORE / "absent"):
            with self.assertRaisesRegex(ValueError, "Python EEG manque"):
                service.start("preparer")
        self.assertIsNone(service.latest())

    def test_interruption_et_exclusion_mutuelle(self):
        ident = "1" * 32
        folder = service.STORE / ident
        folder.mkdir()
        service.write(folder / "etat.json", {"id": ident, "etat": "calcul"})
        service.write(service.STORE / "dernier.json", ident)
        with service.lock():
            self.assertEqual(service.latest()["etat"], "calcul")
            with self.assertRaisesRegex(ValueError, "déjà en cours"):
                service.lock()
        self.assertEqual(service.latest()["etat"], "erreur")
        self.assertFalse((folder / "resultat.json").exists())

    def test_lecture_pendant_publication_sur_volume_windows(self):
        with patch.object(Path, "read_text", side_effect=[FileNotFoundError(), '{"etat":"termine"}']):
            self.assertEqual(service.read(service.STORE / "etat.json"), {"etat": "termine"})

    def test_deux_resultats_et_sauvegarde_repetee(self):
        for char in "12":
            ident = char * 32
            folder = service.STORE / ident
            folder.mkdir()
            service.write(folder / "resultat.json", {"mode": "controle", "resume": char})
            saved = service.archive(ident)
            self.assertEqual(service.archive(ident), saved)
        self.assertEqual(len(list(service.STORE.glob("*/archive.json"))), 2)
