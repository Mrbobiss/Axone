"""Bibliothèque locale des expériences. Une sauvegarde crée une nouvelle entrée."""
import json
import math
import os
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from fastapi import APIRouter, HTTPException, Request
from modeles_laboratoire import LIMITES
from morphologie import lire_swc

ROOT = Path(__file__).resolve().parents[1]
DOSSIER = Path(os.environ.get("AXONE_CARNET_DIR", ROOT / "stockage-local"))
router = APIRouter(prefix="/api")
MODELES = {"hh", "passif-initial", "passif-calibre", "atelier-pas", "atelier-hh"}


def ouvrir():
    DOSSIER.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DOSSIER / "carnet.sqlite3", timeout=10)
    db.execute("CREATE TABLE IF NOT EXISTS experiences (id TEXT PRIMARY KEY, titre TEXT, modele TEXT, date TEXT, contenu TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS notes (id TEXT PRIMARY KEY, date TEXT, categorie TEXT, titre TEXT, texte TEXT)")
    return db


@router.get("/experiences")
def liste():
    with closing(ouvrir()) as db:
        return [dict(id=i,title=t,model=m,date=d) for i,t,m,d in db.execute(
            "SELECT id,titre,modele,date FROM experiences ORDER BY date DESC,id")]


@router.get("/experiences/{ident}")
def lire(ident: str):
    with closing(ouvrir()) as db:
        ligne = db.execute("SELECT contenu FROM experiences WHERE id=?", (ident,)).fetchone()
    if not ligne:
        raise HTTPException(404, "Expérience introuvable.")
    return json.loads(ligne[0])


def valide(d):
    if not isinstance(d, dict) or d.get("schema") != 1 or d.get("model") not in MODELES:
        raise ValueError("Format ou version de modèle inconnu.")
    if not isinstance(d.get("title"), str) or not 1 <= len(d["title"].strip()) <= 140:
        raise ValueError("Donnez un nom de 1 à 140 caractères à l’expérience.")
    if not all(isinstance(d.get(k, {}), dict) for k in ("params","instruments","protocol")):
        raise ValueError("Configuration invalide.")
    p = d["protocol"]
    if d["model"] == "hh":
        if p.get("sweep") not in (22,27,28,30,35):
            raise ValueError("Essai Allen inconnu.")
    else:
        for key, low, high in (("site",0,5999),("pa",-200,200),("duration",1,1200),("delay",0,200),("after",1,200)):
            v = p.get(key)
            if type(v) not in (float,int) or not low <= v <= high or key == "site" and type(v) is not int:
                raise ValueError("Protocole invalide.")
    params = d.get("params", {})
    if d["model"] == "hh":
        bounds = {"area":(500,4000), "sodium":(0,200), "potassium":(0,70), "leak":(.05,.8),
                  "capacitance":(.5,2), "eNa":(35,65), "eK":(-95,-65)}
    else:
        keys = ("sodium",) if d["model"]=="atelier-hh" else ("cm","leak","ra")
        bounds = {k:LIMITES[k] for k in keys}
    for key, v in params.items():
        if key not in bounds or type(v) not in (int,float) or not bounds[key][0] <= v <= bounds[key][1]:
            raise ValueError("Propriété électrique invalide.")
    if d.get("swc") is not None:
        if not d["model"].startswith("passif-") or not isinstance(d["swc"],str) or len(d["swc"])>2000000:
            raise ValueError("Morphologie incompatible.")
        lire_swc(d["swc"])
    if "surface" in d and (type(d["surface"]) not in (int,float) or not 100<=d["surface"]<=4000):
        raise ValueError("Surface de membrane invalide.")
    for key in ("a","b","selected"):
        value = d.get("instruments",{}).get(key,0)
        if type(value) is not int or not 0<=value<6000:
            raise ValueError("Site de sonde invalide.")
    r = d.get("result")
    if r is not None:
        if not isinstance(r,dict) or not 0 < r["dt"] <= 100 or not math.isfinite(r["t0"]):
            raise ValueError("Base de temps invalide.")
        if not 1 <= len(r["series"]) <= 8:
            raise ValueError("Signaux attendus.")
        for signal in r["series"]:
            if not isinstance(signal.get("label"),str) or not 1 <= len(signal["mv"]) <= 100000:
                raise ValueError("Signal invalide.")
            if not all(type(v) in (float,int) and math.isfinite(v) for v in signal["mv"]):
                raise ValueError("Tension invalide.")


@router.post("/experiences", status_code=201)
async def enregistrer(request: Request):
    if request.headers.get("origin") != f"http://{request.headers.get('host')}":
        raise HTTPException(403)
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 12_000_000:
            raise HTTPException(413, "Expérience trop volumineuse.")
        body.extend(chunk)
    try:
        d = json.loads(body)
        valide(d)
        ident = "exp-" + uuid.uuid4().hex
        d.update(id=ident, date=datetime.now(timezone.utc).isoformat(), title=d["title"].strip())
        contenu = json.dumps(d, ensure_ascii=False, allow_nan=False, separators=(",",":"))
    except (ValueError, KeyError, TypeError, OverflowError) as exc:
        raise HTTPException(422, "Expérience invalide. " + str(exc)) from exc
    with closing(ouvrir()) as db, db:
        db.execute("INSERT INTO experiences VALUES (?,?,?,?,?)",
                   (ident,d["title"],d["model"],d["date"],contenu))
    return {"id":ident}


@router.get("/reference/{cle}")
def reference(cle: str):
    if cle in ("19","23"):
        with np.load(ROOT/f"validation-passive/resultats/essai-{cle}.npz") as f:
            t = f["t_ms"]
            series = [{"label":"Cellule Allen · soma","kind":"mesure","mv":(f["delta_bio_mv"]+f["baseline_bio_mv"]).tolist()},
                      {"label":"Passif calibré · soma","kind":"simulation","mv":(f["delta_calibre_mv"]-65).tolist()},
                      {"label":"Passif initial · soma","kind":"simulation","mv":(f["delta_initial_mv"]-65).tolist()}]
    elif cle in ("passif","double","actif","sans_na","temoin","comparaison"):
        with np.load(ROOT/"scientifique/sorties/traces.npz") as f:
            t = f[cle+"_t_ms"] - (100 if cle=="comparaison" else 10)
            series = [{"label":"NEURON · membrane","kind":"simulation","mv":f[cle+"_v_mv"].tolist()}]
    else:
        raise HTTPException(404)
    return dict(dt=float(t[1]-t[0]),t0=float(t[0]),series=series,complete=True,engine="NEURON 9.0.2 · archive")

@router.get("/notes")
def notes():
    with closing(ouvrir()) as db:
        return [dict(id=i,date=d,category=c,title=t,text=b) for i,d,c,t,b in db.execute(
            "SELECT id,date,categorie,titre,texte FROM notes ORDER BY date DESC,id")]


@router.post("/notes", status_code=201)
def ajouter_note(request: Request, note: dict):
    if request.headers.get("origin") != f"http://{request.headers.get('host')}":
        raise HTTPException(403)
    titre, texte, categorie = (note.get(k) for k in ("title","text","category"))
    if not isinstance(titre,str) or not 1<=len(titre.strip())<=140 or not isinstance(texte,str) or not 1<=len(texte.strip())<=20000 or categorie not in ("Hypothèse","Observation","Question ouverte","Lecture","Conclusion"):
        raise HTTPException(422,"Titre, catégorie ou texte invalide.")
    ident = uuid.uuid4().hex
    with closing(ouvrir()) as db, db:
        db.execute("INSERT INTO notes VALUES (?,?,?,?,?)",
                   (ident,datetime.now(timezone.utc).isoformat(),categorie,titre.strip(),texte.strip()))
    return {"id":ident}
