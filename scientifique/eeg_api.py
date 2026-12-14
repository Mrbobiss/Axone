"""Seules les lectures de courbes utilisent NumPy dans le Python du serveur."""
import shutil
import re
import uuid

import numpy as np
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel

import eeg_service as service
from eeg_protocole import SOURCES, RESERVE, manifeste, source_path

router = APIRouter(prefix="/api/eeg")


class Calcul(BaseModel):
    mode: str
    preparation: str = ""
    c: float = 1.0
    parent: str = ""
    config: dict | None = None


def origine(request):
    if request.headers.get("origin") != f"http://{request.headers.get('host')}":
        raise HTTPException(403)


EXPORT_TYPES = {"png":"image/png", "json":"application/json", "csv":"text/csv"}


@router.post("/atelier/export", status_code=201)
async def exporter(request: Request, nom: str):
    origine(request)
    if not re.fullmatch(r"[a-zA-Z0-9 _.-]{1,160}\.(png|json|csv)",nom) or ".." in nom:
        raise HTTPException(422, "Nom de fichier invalide.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content)+len(chunk)>32*1024*1024:
            raise HTTPException(413, "Export supérieur à 32 Mio.")
        content.extend(chunk)
    if not content:
        raise HTTPException(422, "Export vide.")
    folder = service.STORE / "exports"
    folder.mkdir(exist_ok=True, parents=True)
    name = uuid.uuid4().hex[:12]+"-"+nom
    with (folder/name).open("xb") as dest:
        dest.write(content)
    return {"nom": name, "url": "/api/eeg/atelier/export/"+name}


@router.get("/atelier/export/{nom}")
def telecharger_export(nom: str):
    if not re.fullmatch(r"[0-9a-f]{12}-[a-zA-Z0-9 _.-]{1,160}\.(png|json|csv)",nom) or ".." in nom:
        raise HTTPException(404)
    path = service.STORE / "exports" / nom
    if not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, filename=nom[13:], media_type=EXPORT_TYPES[path.suffix[1:]])


def fichier(ident, nom):
    try:
        path = service.dossier(ident) / nom
        if path.is_file():
            return path
    except ValueError:
        pass
    raise HTTPException(404, "Données indisponibles pour ce calcul.")


@router.get("/etat")
def etat():
    pointer = service.STORE / "preparation.json"
    return dict(python=service.PYTHON.is_file(), libre_gio=round(shutil.disk_usage(service.PYTHON.parent
                if service.PYTHON.is_file() else service.ROOT).free / 2**30, 1),
                dernier=service.latest(), preparation=service.read(pointer) if pointer.exists() else None,
                archives=service.archives())


@router.post("/calcul", status_code=202)
def lancer(data: Calcul, request: Request):
    origine(request)
    try:
        ident, _ = service.start(data.mode, data.preparation, data.c, data.parent, data.config)
    except (KeyError, ValueError, FileNotFoundError) as err:
        raise HTTPException(409, str(err)) from err
    return {"id": ident}


@router.get("/atelier/etat")
def atelier_etat():
    sources = [service.read(p) for p in SOURCES.glob("*/manifest.json")]
    return dict(sources=[{"id":s["id"], "titre":s["titre"]} for s in sources],
                archives=[r for r in service.archives() if r["mode"]=="atelier"],
                dernier=service.latest("atelier-dernier.json"),
                reserve=[service.read(p) for p in RESERVE.glob("*/fiche.json")])


@router.get("/source/{ident}/{element}")
def source_eeg(ident: str, element: str, debut: int=0):
    try:
        m=manifeste(ident)
    except ValueError as e:
        raise HTTPException(404,str(e)) from e
    folder=source_path(ident)
    if element=="manifest":
        return m
    if element=="tete":
        return service.read(folder/"tete.json")
    if element!="bloc" or not 0<=debut<m["n"]:
        raise HTTPException(404,"Extrait indisponible.")
    signal=np.load(folder/"signal.npy",mmap_mode="r")
    count=int(round(m["fs"]*2))
    return Response(signal[debut:debut+count].tobytes(),media_type="application/octet-stream")


@router.post("/atelier/reserve",status_code=201)
async def reserver(request: Request, nom: str, participant: str, provenance: str):
    import tempfile
    from starlette.concurrency import run_in_threadpool
    from eeg_reserve import deposer
    origine(request)
    with tempfile.TemporaryFile() as temp:
        async for part in request.stream():
            temp.write(part)
        temp.seek(0)
        try:
            return await run_in_threadpool(deposer,temp,nom,participant,provenance)
        except ValueError as err:
            raise HTTPException(409,str(err)) from err


@router.get("/{ident}/preparation")
def preparation(ident: str):
    return service.read(fichier(ident, "preparation.json"))


@router.get("/{ident}/etat")
def statut(ident: str):
    info = service.read(fichier(ident, "etat.json"))
    if info["etat"] == "calcul":
        service.latest("atelier-dernier.json" if info["mode"] in ("indexer", "atelier") else "dernier.json")
        info = service.read(fichier(ident, "etat.json"))
    return info


@router.get("/{ident}/essai/{index}")
def essai(ident: str, index: int, canal: int = 0):
    data = np.load(fichier(ident, "courbes.npy"), mmap_mode="r")
    if not 0 <= index < len(data) or not 0 <= canal < data.shape[1]:
        raise HTTPException(404, "Essai ou électrode inconnu.")
    return {"uv": data[index, canal].tolist()}


@router.get("/{ident}/resultat")
def resultat(ident: str):
    try:
        return service.resultat_atelier(ident)
    except (ValueError, FileNotFoundError) as err:
        raise HTTPException(404, "Résultat indisponible.") from err


@router.post("/{ident}/enregistrer")
def enregistrer(ident: str, request: Request):
    origine(request)
    fichier(ident, "resultat.json")
    return service.archive(ident)
