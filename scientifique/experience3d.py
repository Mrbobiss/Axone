"""Un moteur NEURON par connexion, avec commande de temps et mesure simultanée de V."""
import math
from pathlib import Path

import numpy as np
import neuron
from neuron import h
from modeles_laboratoire import ATELIERS, construire, regler


SOURCE = Path(__file__).resolve().parents[1] / "donnees/allen-464212183.swc"
DT, INTERVALLE = 0.025, 0.25


class Experience:
    def __init__(self, cellule, modele="passif-initial", params=None):
        self.modele = modele
        self.params = regler(cellule, modele, params or {})
        self.cellule = cellule
        self.pointeurs = h.PtrVector(len(cellule.segments))
        self.tensions = h.Vector(len(cellule.segments))
        for i, seg in enumerate(cellule.segments):
            self.pointeurs.pset(i, seg._ref_v)
        self.electrode = None

    def reset(self, site=0, pa=20, duree=35, delai=10, apres=35, params=None):
        if type(site) is not int or not 0 <= site < len(self.cellule.segments):
            raise ValueError("Site de stimulation inconnu.")
        if not all(type(v) in (float,int) and math.isfinite(v) for v in (pa,duree,delai,apres)):
            raise ValueError("Courant ou durée invalide.")
        if not -200 <= pa <= 200 or not 1 <= duree <= 1200 or not 0 <= delai <= 200 or not 1 <= apres <= 200:
            raise ValueError("Courant attendu entre −200 et +200 pA, durée entre 1 et 100 ms.")
        if params is not None:
            self.params = regler(self.cellule, self.modele, params)
        self.electrode = h.IClamp(self.cellule.segments[site])
        self.electrode.delay, self.electrode.dur, self.electrode.amp = delai, duree, pa/1000
        self.frame, self.fin = 0, math.ceil((delai+duree+apres)/INTERVALLE)
        h.CVode().active(0)
        h.secondorder, h.dt, h.celsius = 0, DT, 6.3 if self.modele in ATELIERS else 34
        if self.modele == "atelier-hh":
            h.usetable_hh = 0
        h.finitialize(-65)
        self.pointeurs.gather(self.tensions)
        return {"kind":"reset", "volts":self.tensions.to_python(), "step":INTERVALLE, "dt":DT,
                "end":self.fin, "site":site, "pa":pa, "duration":duree, "delay":delai, "after":apres,
                "model":self.modele, "params":self.params,
                "engine":neuron.__version__}

    def avancer(self, frames):
        if type(frames) is not int or not 1 <= frames <= 32:
            raise ValueError("Nombre de pas demandé invalide.")
        count = min(frames, self.fin-self.frame)
        bloc = np.empty((count,len(self.cellule.segments)),dtype="<f4")
        for i in range(count):
            for _ in range(round(INTERVALLE/DT)):
                h.fadvance()
            self.pointeurs.gather(self.tensions)
            bloc[i] = self.tensions.as_numpy()
        self.frame += count
        return bloc.tobytes()


def moteur(pipe):
    exp = None
    try:
        while True:
            commande = pipe.recv()
            try:
                op = commande["op"]
                if op == "load":
                    swc = commande.get("swc")
                    if swc is not None and (not isinstance(swc,str) or len(swc)>2_000_000):
                        raise ValueError("Le SWC doit être un texte de moins de 2 Mo.")
                    modele = commande.get("model", "passif-initial")
                    cellule = construire(modele, swc, SOURCE, commande.get("surface",1000))
                    exp = Experience(cellule, modele, commande.get("params"))
                    protocole = commande.get("protocol", {})
                    reponse = exp.reset(protocole.get("site",0), protocole.get("pa",20),
                                        protocole.get("duration",35), protocole.get("delay",10),
                                        protocole.get("after",35))
                    reponse.update(kind="ready", geometry=cellule.geometrie())
                elif op == "reset" and exp is not None:
                    reponse = exp.reset(commande["site"], commande["pa"], commande["duration"],
                                        commande.get("delay",10), commande.get("after",35), commande.get("params"))
                elif op == "advance" and exp is not None:
                    reponse = exp.avancer(commande["frames"])
                else:
                    raise ValueError("Commande inconnue ou cellule absente.")
            except (ValueError, KeyError, TypeError) as exc:
                reponse = {"kind":"error", "message":str(exc)}
            pipe.send(reponse)
    except (EOFError, BrokenPipeError):
        pass
    finally:
        pipe.close()
