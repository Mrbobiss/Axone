"""Un protocole descriptif lie paramètres, source et exécution explicite."""
import re
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StrictInt, ConfigDict

from bibliotheque_eeg import worker
from eeg_api import origine
from eeg_protocole import manifeste, source_path
from eeg_service import STORE, instant, lock, read, write

router=APIRouter(prefix="/api/classique")
ARCHIVES=STORE/"instruments"


class Protocole(BaseModel):
    model_config=ConfigDict(allow_inf_nan=False)
    source: str
    sha256: str
    description_sha256: str
    titre: str = Field(min_length=1,max_length=150)
    hypothese: str=Field(default="",max_length=1500)
    observation: str=""
    parent: str=""
    instrument: Literal["evoque","prestimulus","topographie","spectre","ondelettes","coherence","artefacts","motif"]
    canaux: list[StrictInt]=Field(max_length=2048)
    codes: list[StrictInt]=Field(default_factory=list,max_length=128)
    debut: float=Field(ge=0)
    fin: float=Field(ge=0)
    recherche_debut: float=Field(default=0,ge=0)
    recherche_fin: float | None=Field(default=None,ge=0)
    avant: float=Field(default=-100,ge=-60000,le=60000)
    apres: float=Field(default=400,ge=-60000,le=60000)
    baseline: bool=False
    base_debut: float=-100
    base_fin: float=0
    fmin: float=0
    fmax: float=40
    segment: float=Field(default=1,gt=0,le=300)
    recouvrement: float=Field(default=50,ge=0,lt=100)
    cycles: float=Field(default=4,ge=1,le=20)
    frequences: int=Field(default=16,ge=3,le=64)
    pas_ms: float=Field(default=100,gt=0)
    echelle: float=Field(default=100,gt=0)
    amplitude: float=Field(default=150,gt=0)
    plat: float=Field(default=.1,ge=0)
    saut: float=Field(default=75,gt=0)
    detection: str=Field(default="",max_length=32)
    signalements: list[StrictInt]=Field(default_factory=list,max_length=25000)


def dossier(ident):
    if not re.fullmatch(r"[a-f0-9]{32}",ident) or not (ARCHIVES/ident/"fiche.json").is_file():
        raise ValueError("Protocole introuvable.")
    return ARCHIVES/ident


def source(c):
    m=manifeste(c["source"])
    if (m["sha256"],m["description_sha256"])!=(c["sha256"],c["description_sha256"]):
        raise ValueError("La version de la source diffère de celle du protocole.")
    return source_path(c["source"])


@router.get("")
def liste():
    return sorted([read(p) for p in ARCHIVES.glob("*/fiche.json")],key=lambda s:s["date"],reverse=True)


@router.get("/{ident}")
def detail(ident:str):
    try:
        job=dossier(ident)
        fiche=read(job/"fiche.json")
        return dict(fiche,config=read(job/"config.json"),resultat=read(job/"mesure.json") if fiche["etat"]=="Terminé" else None)
    except ValueError as err:raise HTTPException(404,str(err)) from err


@router.post("/preparer/{action}",status_code=201)
def preparer(action:str,proto:Protocole,request:Request):
    origine(request)
    if action not in ("brouillon","verifier"):raise HTTPException(404)
    c=proto.model_dump()
    try:
        if action=="verifier" and not c["hypothese"].strip():
            raise ValueError("Écrivez votre hypothèse ou votre objectif exploratoire avant la vérification.")
        folder=source(c)
        if c["parent"]:
            dossier(c["parent"])
        if c["detection"] or c["signalements"]:
            detect=dossier(c["detection"])
            origine_detect=read(detect/"config.json")
            if (origine_detect["instrument"]!="artefacts" or read(detect/"fiche.json")["etat"]!="Terminé"
                    or any(c[key]!=origine_detect[key] for key in ("source","sha256","description_sha256"))
                    or c["instrument"] not in ("evoque","prestimulus")):
                raise ValueError("Choisissez une détection terminée sur cette acquisition pour une analyse événementielle.")
            flags=read(detect/"mesure.json")["signalements"]
            if len(set(c["signalements"]))!=len(c["signalements"]) or any(i<0 or i>=len(flags) for i in c["signalements"]):
                raise ValueError("Signalement inconnu dans cette détection.")
            c["annotations"]=[flags[i] for i in c["signalements"]]
        if c["observation"]:
            from observations_eeg import detail as lire_note
            note=lire_note(uuid.UUID(c["observation"]))
            if (note["source"],note["description_sha256"])!=(c["source"],c["description_sha256"]):
                raise ValueError("Cette observation provient d’une autre acquisition.")
        ident=uuid.uuid4().hex;job=ARCHIVES/ident;job.mkdir(parents=True)
        write(job/"config.json",c)
        bilan=None
        if action=="verifier":
            with lock():
                worker("instruments_classiques.py",[folder,job,"verifier"],job)
            bilan=read(job/"mesure.json")
        fiche=dict(id=ident,titre=c["titre"],source=c["source"],instrument=c["instrument"],parent=c["parent"],
                   date=instant(),etat="Vérifié" if bilan is not None else "Brouillon")
        write(job/"fiche.json",fiche)
        return dict(fiche,bilan=bilan)
    except (ValueError,OSError) as err:raise HTTPException(422,str(err)) from err


@router.post("/{ident}/lancer")
def lancer(ident:str,request:Request):
    origine(request)
    try:
        job=dossier(ident)
        with lock():
            fiche=read(job/"fiche.json")
            if fiche["etat"]=="Terminé":return detail(ident)
            if fiche["etat"]!="Vérifié":raise ValueError("Vérifiez d’abord ce protocole.")
            c=read(job/"config.json")
            worker("instruments_classiques.py",[source(c),job,"calculer"],job)
            fiche.update(etat="Terminé",execution=instant())
            write(job/"fiche.json",fiche)
            return detail(ident)
    except (ValueError,OSError) as err:raise HTTPException(422,str(err)) from err
