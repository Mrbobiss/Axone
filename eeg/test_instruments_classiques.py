"""Tests numériques sur sinusoïdes synthétiques seulement."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from instruments_classiques import executer


class InstrumentsTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup);self.folder=Path(tmp.name)
        fs=200;t=np.arange(2000)/fs
        wave=np.sin(2*np.pi*10*t)*12
        self.data=np.column_stack((wave,wave,np.zeros_like(wave)))
        np.save(self.folder/"signal.npy",self.data)
        np.save(self.folder/"invalides.npy",np.zeros(len(t),dtype=bool))
        self.m=dict(fs=fs,n=len(t),canaux=["A","B","C"],mm=[[0,80,40],[-50,0,50],[55,0,50]],
                    classes={"1":"A"},evenements=[dict(sample=i,code=1) for i in [3,400,800,1200]])
        self.c=dict(canaux=[0],codes=[1],debut=0,fin=10,avant=-200,apres=0,baseline=False,
                    base_debut=-100,base_fin=0,segment=1,recouvrement=50,fmin=5,fmax=20,cycles=3,
                    frequences=12,pas_ms=100,echelle=100,amplitude=100,plat=.1,saut=50)
    def mesure(self,mode,**kw):
        return executer(self.m,self.folder,dict(self.c,instrument=mode,**kw))

    def test_frequences_et_coherence(self):
        s=self.mesure("spectre")["series"][0]
        self.assertEqual(s["x"][np.argmax(s["y"])],10)
        self.assertAlmostEqual(s["puissance_uv2"],72,places=7)
        co=self.mesure("coherence",canaux=[0,1])["series"][0]
        self.assertAlmostEqual(co["y"][co["x"].index(10)],1)
        with self.assertRaises(ValueError):self.mesure("coherence",fin=1,canaux=[0,1])
        self.assertEqual(len(self.mesure("ondelettes")["z"]),12)

    def test_pre_stimulus_et_evoque(self):
        a=self.mesure("prestimulus")
        self.assertEqual(a["effectifs"][0]["essais"],3)
        self.assertLess(max(a["series"][0]["x"]),0)
        self.assertEqual(len(a["exclusions"]),1)
        ann=[dict(voie="A",debut=390,fin=400),dict(voie="B",debut=760,fin=800)]
        revise=self.mesure("prestimulus",annotations=ann)
        self.assertEqual(revise["effectifs"][0]["essais"],2)
        self.assertEqual(revise["exclusions"][-1]["motif"],"signalement retenu dans le protocole")
        for e in self.m["evenements"]:self.data[e["sample"]:e["sample"]+20]+=10000
        np.save(self.folder/"signal.npy",self.data)
        self.assertEqual(self.mesure("prestimulus")["series"],a["series"])
        self.assertGreater(self.mesure("evoque",apres=100)["series"][0]["moyenne_uv"],0)

    def test_topographie_et_artefacts(self):
        a=self.mesure("topographie",canaux=[0,1,2],fin=1)
        self.assertEqual(a["samples"][-1],180)
        self.assertTrue(any(v is None for row in a["cartes"][0] for v in row))
        self.assertEqual(len(self.mesure("artefacts",canaux=[2])["signalements"]),10)
        self.m["mm"][1]=None
        with self.assertRaises(ValueError):self.mesure("topographie",canaux=[0,1,2])

    def test_motif_exclut_reference_et_annotations(self):
        rng=np.random.default_rng(42)
        self.data[:,0]=rng.normal(size=2000)
        self.data[400:440,0]=2*self.data[:40,0]+17
        self.data[800:840,0]=self.data[:40,0]
        np.save(self.folder/"signal.npy",self.data)
        bad=np.zeros(2000,dtype=bool);bad[825]=True
        np.save(self.folder/"invalides.npy",bad)
        r=self.mesure("motif",debut=0,fin=.2,recherche_debut=0,recherche_fin=5)
        self.assertEqual(r["passages"][0]["debut"],400)
        self.assertAlmostEqual(r["passages"][0]["coefficient"],1.)
        self.assertTrue(all(p["debut"]>=40 and not p["debut"]<=825<p["fin"] for p in r["passages"]))
