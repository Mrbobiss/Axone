"""Réglages de session. Les références scientifiques restent en lecture seule."""
import json
import math
from pathlib import Path

from morphologie import Cellule

ROOT = Path(__file__).resolve().parents[1]
GEL = ROOT / "validation-passive/resultats/gel.json"
PASSIFS = ("passif-initial", "passif-calibre")
ATELIERS = ("atelier-pas", "atelier-hh")
LIMITES = {"cm": (.1, 10), "leak": (.005, 2), "ra": (10, 500), "sodium": (0, 200)}


def regler(cellule, modele, modifications):
    if modele not in PASSIFS + ATELIERS:
        raise ValueError("Version de modèle inconnue.")
    g, cm, ra = .1, 1, 150
    if modele == "passif-calibre":
        fit = json.loads(GEL.read_text())["fits"][0]
        g, cm = fit["params"]
        ra = fit["ra"]
    valeurs = {"cm": cm, "leak": g, "ra": ra}
    if modele == "atelier-hh":
        valeurs = {"sodium": 120.0}
    if not isinstance(modifications, dict) or modifications.keys() - valeurs.keys():
        raise ValueError("Propriété incompatible avec ce modèle.")
    for cle, valeur in modifications.items():
        mini, maxi = LIMITES[cle]
        if type(valeur) not in (int, float) or not math.isfinite(valeur) or not mini <= valeur <= maxi:
            raise ValueError("Valeur hors limites pour " + cle)
    valeurs.update(modifications)
    for sec in cellule.sections:
        if modele == "atelier-hh":
            if sec.has_membrane("pas"):
                sec.uninsert("pas")
            sec.insert("hh")
            sec.ena, sec.ek = 50, -77
            sec.gnabar_hh, sec.gkbar_hh = valeurs["sodium"]/1000, .036
            sec.gl_hh, sec.el_hh = .0003, -54.387
        else:
            sec.cm, sec.Ra, sec.g_pas = valeurs["cm"], valeurs["ra"], valeurs["leak"]/1000
    return valeurs


def construire(modele, swc, source, surface=1000):
    if modele in ATELIERS:
        if swc is not None:
            raise ValueError("Cet atelier utilise une membrane de 1 000 µm².")
        if type(surface) not in (float,int) or not 100 <= surface <= 4000:
            raise ValueError("Surface d’atelier hors limites.")
        rayon = math.sqrt(surface/(4*math.pi))
        return Cellule(f"1 1 0 0 0 {rayon} -1")
    return Cellule(source.read_text() if swc is None else swc)
