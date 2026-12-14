"""Contrôles sans réseau ni données humaines. Un faux transport sert une séance BIDS."""
import hashlib
import io
import json
import tempfile
import time
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote

import numpy as np
import bibliotheque_eeg as jobs
import bibliotheque_api as api
import catalogue_nemar as nemar


def acquisition():
    base="sub-01/eeg/sub-01_task-test"
    raw=base+"_eeg"
    header=("Brain Vision Data Exchange Header File Version 1.0\n[Common Infos]\n"
        "Codepage=UTF-8\nDataFile=sub-01_task-test_eeg.eeg\nMarkerFile=sub-01_task-test_eeg.vmrk\n"
        "DataFormat=BINARY\nDataOrientation=MULTIPLEXED\nNumberOfChannels=3\nSamplingInterval=5000\n"
        "[Binary Infos]\nBinaryFormat=INT_16\n[Channel Infos]\nCh1=Fz,,1,µV\nCh2=Cz,,1,µV\nCh3=Pz,,1,µV\n")
    t=np.arange(2000)/200
    data=np.round(40*np.sin(2*np.pi*10*t)).astype("<i2")
    names=["Fz","Cz","Pz"]
    return raw+".vhdr",{
        raw+".vhdr":header.encode(),raw+".eeg":np.column_stack((data,data//2,np.roll(data,3))).astype("<i2").tobytes(),
        raw+".vmrk":b"Brain Vision Data Exchange Marker File, Version 1.0\n[Common Infos]\nDataFile=sub-01_task-test_eeg.eeg\n[Marker Infos]\nMk1=Stimulus,S 1,201,1,0\n",
        "dataset_description.json":b'{"Name":"Axone synth","BIDSVersion":"1.8.0","DatasetType":"raw"}',
        "task-test_eeg.json":b'{"TaskName":"test","SamplingFrequency":200,"PowerLineFrequency":50,"EEGReference":"FCz","SoftwareFilters":"n/a"}',
        base+"_channels.tsv":("name\ttype\tunits\n"+"".join(n+"\tEEG\tµV\n" for n in names)).encode(),
        base+"_events.tsv":b"onset\tduration\ttrial_type\n1\t0\tA\n2\t0\tB\n3\t0\tA\n4\t0\tB\n",
        "task-test_events.json":b'{"trial_type":{"Description":"synthetic label"}}',
        "sub-02/eeg/sub-02_task-test_eeg.vhdr":b"other"}


class Source(io.BytesIO):
    def __init__(self,data,offset=0):
        super().__init__(data[offset:]);self.status=206 if offset else 200
        self.headers={"Content-Range":f"bytes {offset}-{len(data)-1}/{len(data)}"}


class ImportTest(unittest.TestCase):
    def setUp(self):
        stack=ExitStack();self.addCleanup(stack.close)
        self.root=Path(stack.enter_context(tempfile.TemporaryDirectory()))
        for name,val in (("SOURCES","sources"),("RESERVE","reserve"),("IMPORTS","imports")):
            stack.enter_context(patch.object(jobs,name,self.root/val))
        import eeg_service
        stack.enter_context(patch.object(eeg_service,"STORE",self.root))
        self.path,self.files=acquisition()
        self.index={p:dict(path=p,size=len(v),checksum=hashlib.sha256(v).hexdigest(),checksum_algorithm="sha256") for p,v in self.files.items()}
        stack.enter_context(patch.object(nemar,"etude",return_value=dict(nom="Fictif",version="v1.0.0",doi=None,licence="CC0",origine="ds000099")))
        stack.enter_context(patch.object(nemar,"manifeste",return_value=self.index))
        def get(url,headers):
            p=unquote(url.split("/v1.0.0/")[1]);offset=int(headers.get("Range","bytes=0-").split("=")[1].split("-")[0])
            return Source(self.files[p],offset)
        stack.enter_context(patch.object(nemar,"ouvrir",side_effect=get))

    def test_import_controle_reprise_et_hors_ligne(self):
        plan=jobs.plan_nemar("on000099","v1.0.0",self.path)
        paths=[f["path"] for f in plan["fichiers"]]
        self.assertIn("task-test_events.json",paths)
        self.assertFalse(any("sub-02" in p for p in paths))
        ident=jobs.creer(plan)
        d=jobs.dossier(ident)
        part=d/"version/originaux"/(self.path+".axone-part")
        part.parent.mkdir(parents=True,exist_ok=True)
        part.write_bytes(self.files[self.path][:50])
        jobs.importer(ident)
        for _ in range(500):
            s=jobs.etat(ident)
            if s["etat"] in ("Interrompu","Disponible"):break
            time.sleep(.1)
        self.assertEqual(s["etat"],"Disponible",s)
        folder=jobs.SOURCES/s["source"]
        m=json.loads((folder/"manifest.json").read_text())
        self.assertEqual(m["fs"],200)
        self.assertEqual(m["canaux"],["Fz","Cz","Pz"])
        self.assertFalse(m["tiny"])
        self.assertEqual(len(m["evenements"]),4)
        self.assertEqual(m["mm"],[None]*3)
        for path in paths:self.assertEqual((folder/"originaux"/path).read_bytes(),self.files[path])
        self.assertEqual(np.load(folder/"signal.npy",mmap_mode="r").shape,(2000,3))
        self.assertEqual(jobs.creer(plan),ident)

    def test_refus_reserve_et_empreinte(self):
        p=jobs.RESERVE/"x";p.mkdir(parents=True)
        (p/"fiche.json").write_text(json.dumps(dict(participant="ds000099 / sub-01",nom="autre",sha256="reserve")))
        with self.assertRaisesRegex(ValueError,"réserve"):
            jobs.creer(jobs.plan_nemar("on000099","v1.0.0",self.path))
        f=self.root/"copie";f.write_bytes(b"erreur")
        with self.assertRaises(ValueError):jobs.verifier_fichier(f,self.index[self.path])
        for path in ("../secret","/absolu","sub-01/../autre","A:\\signal"):
            with self.assertRaises(ValueError):nemar.chemin_sur(path)
