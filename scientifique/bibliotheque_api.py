"""Bibliothèque dans le serveur local. Aucun transfert au démarrage."""
import configparser
import json
import subprocess
import re
import shutil
import uuid
from pathlib import Path
from urllib.error import URLError

import numpy as np
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import bibliotheque_eeg as bib
import catalogue_nemar as nemar
import questions_etude
from eeg_api import origine
from eeg_service import read


router=APIRouter(prefix="/api/bibliotheque")


def service(fn,*args):
    try:
        return fn(*args)
    except URLError as err:
        raise HTTPException(502,"NEMAR est indisponible pour cette requête. Réessayez ou ouvrez Sur mon PC.") from err
    except (ValueError, KeyError, OSError, TimeoutError) as err:
        raise HTTPException(422,str(err)) from err


class Selection(BaseModel):
    etude: str
    version: str
    passage: str


@router.post("/questions")
def questions(s: Selection, request:Request):
    origine(request)
    plan=service(bib.plan_nemar,s.etude,s.version,s.passage)
    service(bib.verifier_reserve,plan)
    ident="acq-"+bib.ident_nemar(plan)
    return dict(service(questions_etude.distant,plan),ident=ident,
                locale=(bib.SOURCES/ident/"manifest.json").is_file())


class Fichier(BaseModel):
    path: str = Field(max_length=1000)
    size: int = Field(ge=0)


class Local(BaseModel):
    titre: str = Field(min_length=1,max_length=200)
    participant: str = Field(min_length=1,max_length=140)
    passage: str
    fichiers: list[Fichier] = Field(min_length=1,max_length=10000)


@router.get("/recherche")
def recherche(termes: str="", eeg: bool=True):
    if len(termes)>500:
        raise HTTPException(422,"Recherche trop longue.")
    return service(nemar.rechercher,[s.strip() for s in termes.split("|") if s.strip()],eeg)


@router.get("/etude/{ident}")
def fiche(ident: str):
    return service(nemar.etude,ident)


@router.get("/passages/{ident}/{version}")
def passages(ident: str,version: str):
    files=service(nemar.manifeste,ident,version)
    return [{"path":p,**nemar.entites(p)} for p in nemar.passages(files)]


@router.post("/traduction/{ident}")
def traduction(ident: str,request:Request):
    origine(request)
    d=service(nemar.etude,ident)
    text=d["nom"]+"\n"+(d["original"] or "")
    try:
        r=subprocess.run([str(bib.CLASSIQUE),str(bib.ROOT/"eeg/traduire_notice.py")],input=json.dumps(text[:5000]),
                         capture_output=True,text=True,timeout=120,check=True)
        return dict(texte=json.loads(r.stdout),tronque=len(text)>5000)
    except (OSError,ValueError,subprocess.SubprocessError) as err:
        raise HTTPException(503,"Traduction locale indisponible. Le texte original reste accessible.") from err


@router.post("/selection")
def selection(s: Selection, request: Request):
    origine(request)
    plan=service(bib.plan_nemar,s.etude,s.version,s.passage)
    service(bib.verifier_reserve,plan)
    fichiers=plan["fichiers"]
    return dict(fichiers=fichiers,taille=sum(f["size"] for f in fichiers) if all(f["size"] is not None for f in fichiers) else None,
                apercu=s.passage.lower().endswith(".vhdr") and any(f["path"].lower().endswith(".eeg") for f in fichiers))


def extrait(plan):
    """Petit extrait BrainVision, depuis les originaux de la version sélectionnée."""
    bib.verifier_reserve(plan)
    path=plan["passage"]
    if not path.lower().endswith(".vhdr"):
        raise ValueError("Aperçu distant indisponible pour ce format. Les mesures seront accessibles après import.")
    def morceau(p,n,exiger_plage):
        url=nemar.url_source(plan["etude"],plan["version"],p)
        with nemar.ouvrir(url,{"Range":f"bytes=0-{n-1}"}) as resp:
            if exiger_plage and (resp.status!=206 or not resp.headers.get("Content-Range","").startswith("bytes 0-")):
                raise ValueError("La source ne propose pas de lecture partielle vérifiable.")
            return resp.read(n)
    header=morceau(path,131072,False).decode("utf-8-sig",errors="replace")
    cfg=configparser.ConfigParser(interpolation=None,strict=False)
    cfg.read_string(header[header.index("["):].partition("[Comment]")[0])
    common=cfg["Common Infos"]
    if common["DataOrientation"].upper()!="MULTIPLEXED" or cfg["Binary Infos"].get("UseBigEndianOrder","no").lower()=="yes":
        raise ValueError("Encodage disponible après import.")
    n=int(common["NumberOfChannels"])
    fs=1e6/float(common["SamplingInterval"])
    dt={"INT_16":"<i2","UINT_16":"<u2","INT_32":"<i4","IEEE_FLOAT_32":"<f4"}.get(cfg["Binary Infos"]["BinaryFormat"])
    if not dt or not 1<=n<=2048 or not 0<fs<=200000:
        raise ValueError("Caractéristiques non prises en charge pour cet aperçu.")
    dest=str(Path(path).parent/common["DataFile"])
    if dest not in {f["path"] for f in plan["fichiers"]}:
        raise ValueError("Fichier compagnon absent de la sélection.")
    params=cfg["Channel Infos"]["Ch1"].split(",")
    unit=params[3].strip().lower().replace("μ","µ")
    coefficient={"µv":1,"uv":1,"mv":1000,"v":1e6}.get(unit)
    if coefficient is None:
        raise ValueError("Unité de la première voie inconnue.")
    stride=n*np.dtype(dt).itemsize
    frames=min(max(1,round(fs*2)),1048576//stride)
    buf=morceau(dest,frames*stride,True)
    values=np.frombuffer(buf[:len(buf)//stride*stride],dtype=dt).reshape(-1,n)[:,0]
    step=max(1,len(values)//1000)
    return dict(nom=params[0],fs=fs,pas=step,uv=(values[::step]*float(params[2] or 1)*coefficient).tolist(),
                version=plan["version"])


@router.post("/apercu")
def apercu(s: Selection, request: Request):
    origine(request)
    plan=service(bib.plan_nemar,s.etude,s.version,s.passage)
    return service(extrait,plan)


@router.post("/importer")
def importer(s: Selection, request: Request):
    origine(request)
    plan=service(bib.plan_nemar,s.etude,s.version,s.passage)
    ident=service(bib.creer,plan)
    service(bib.importer,ident)
    return {"id":ident}


@router.post("/local")
def local(data: Local,request:Request):
    origine(request)
    files={str(service(nemar.chemin_sur,f.path)):f.model_dump() for f in data.fichiers}
    if data.passage not in files or Path(data.passage).suffix.lower() not in nemar.FORMAT:
        raise HTTPException(422,"Sélectionnez un enregistrement EEG pris en charge.")
    if data.passage in nemar.passages(files):
        pieces=nemar.selection(files,data.passage)
    else:
        pieces=[f for p,f in files.items() if p==data.passage or
                (Path(p).parent==Path(data.passage).parent and Path(p).suffix.lower() in (".eeg",".vmrk",".fdt",".dat"))]
    participant=data.participant.strip()
    if not participant or not data.titre.strip():
        raise HTTPException(422,"Indiquez le participant et la provenance.")
    plan=dict(catalogue="Local",etude=data.titre.strip(),titre=data.titre.strip(),passage=data.passage,version="copie locale",
              participant=participant,alias=[participant],doi=None,licence=None,fichiers=pieces)
    return {"id":service(bib.creer,plan),"fichiers":[f["path"] for f in pieces]}


@router.put("/local/{ident}")
async def envoyer(ident: str, path: str, request:Request):
    origine(request)
    folder=service(bib.dossier,ident)
    plan=read(folder/"plan.json")
    spec=next((f for f in plan["fichiers"] if f["path"]==path),None)
    if plan["catalogue"]!="Local" or not spec or (folder/"etat.json").is_file() and bib.etat(ident)["etat"]=="Disponible":
        raise HTTPException(422,"Fichier hors de la sélection.")
    dest=folder/"version/originaux"/path
    temp=folder/(uuid.uuid4().hex+".part")
    if shutil.disk_usage(folder).free < spec["size"]+32*bib.CHUNK:
        raise HTTPException(409,"Espace disque insuffisant.")
    try:
        with bib.exclusif(folder/"travail.lock"), temp.open("xb") as f:
            n=0
            async for chunk in request.stream():
                n+=len(chunk)
                if n>spec["size"]:
                    raise HTTPException(422,"Le fichier dépasse la taille annoncée.")
                await run_in_threadpool(f.write,chunk)
            if n!=spec["size"]:
                raise HTTPException(422,"Transfert incomplet.")
            f.flush()
            dest.parent.mkdir(parents=True,exist_ok=True)
            temp.replace(dest)
    except ValueError as err:
        raise HTTPException(409,str(err)) from err
    finally:
        temp.unlink(missing_ok=True)
    return {"octets":n}


@router.get("/locale")
def bibliotheque():
    sources=[]
    for p in bib.SOURCES.glob("*/manifest.json"):
        m=read(p)
        sources.append({k:m.get(k) for k in ("id","titre","participant","fs","n","canaux","provenance")} |
                       dict(evenements=len(m["evenements"]),positions=sum(i is not None for i in m["mm"]),
                            tiny=m.get("tiny",True)))
    jobs=[]
    for p in sorted(bib.IMPORTS.glob("*/plan.json"),key=lambda f:f.stat().st_mtime,reverse=True):
        info=read(p)
        jobs.append(dict(id=info["id"],titre=Path(info["passage"]).name,catalogue=info["catalogue"],**bib.etat(info["id"])))
    return dict(sources=sources,imports=jobs)


@router.post("/imports/{ident}/{action}")
def commande(ident: str, action: str,request:Request):
    origine(request)
    folder=service(bib.dossier,ident)
    if action=="reprendre":
        service(bib.importer,ident)
    elif action=="interrompre":
        (folder/"arreter").touch()
    else:
        raise HTTPException(404)
    return {"id":ident}
