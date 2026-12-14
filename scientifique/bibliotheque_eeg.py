"""Imports EEG versionnés. Les fichiers partiels sont privés jusqu'à publication."""
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
import uuid
from contextlib import contextmanager
from pathlib import Path

from eeg_service import ROOT, STORE, instant, lock, read, write
from eeg_protocole import SOURCES, RESERVE
import catalogue_nemar as nemar

IMPORTS = STORE / "bibliotheque" / "imports"
CLASSIQUE = Path(os.environ.get("AXONE_CLASSIQUE_PYTHON", Path.home()/".venvs/axone-eeg-classique/bin/python"))
CHUNK = 1024**2


def worker(script, args, folder, cancel=None):
    if not CLASSIQUE.is_file():
        raise ValueError("Environnement classique manquant. Installez eeg/installer-classiques.sh.")
    env=dict(os.environ, OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", MPLBACKEND="Agg")
    with (folder/"journal.txt").open("w") as log:
        proc=subprocess.Popen([str(CLASSIQUE),str(ROOT/"eeg"/script),*map(str,args)],env=env,stdout=log,stderr=log)
        try:
            while True:
                try:
                    code=proc.wait(timeout=.5)
                    break
                except subprocess.TimeoutExpired:
                    if cancel and cancel.exists():
                        raise ValueError("Import interrompu à votre demande.")
        finally:
            if proc.poll() is None:
                proc.terminate()
                proc.wait()
    if code:
        error=folder/"erreur.txt"
        raise ValueError(error.read_text()[:600] if error.exists() else "Lecture impossible. Consultez le journal local.")


def verifier_reserve(plan, hashes=()):
    noms={v.strip().casefold() for v in plan["alias"]}
    hashes=set(hashes) | {f.get("checksum") for f in plan["fichiers"] if f.get("checksum_algorithm")=="sha256"}
    for fiche in RESERVE.glob("*/fiche.json"):
        r=read(fiche)
        if r["participant"].strip().casefold() in noms or r["sha256"] in hashes:
            raise ValueError("Ce participant ou fichier figure dans la réserve indépendante.")
        if r["nom"]==Path(plan["passage"]).name:
            raise ValueError("Ce nom de fichier existe dans la réserve. Vérifiez la provenance avant l’exploration.")


def dossier(ident):
    if not re.fullmatch(r"[a-f0-9]{32}",ident) or not (IMPORTS/ident/"plan.json").is_file():
        raise ValueError("Import introuvable.")
    return IMPORTS/ident


@contextmanager
def exclusif(path):
    with path.open("a+b") as guard:
        try:
            fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Cet import est déjà en cours.") from None
        yield


def plan_nemar(ident, version, passage):
    d=nemar.etude(ident)
    if version != d["version"]:
        raise ValueError("La fiche a changé de version. Rouvrez l’étude pour consulter ses conditions avant import.")
    index=nemar.manifeste(ident,version)
    files=nemar.selection(index,passage)
    ent=nemar.entites(passage)
    subject="sub-"+ent["sub"]
    participant=ident+" / "+subject
    plan=dict(catalogue="NEMAR",etude=ident,version=version,passage=passage,titre=d["nom"],
                participant=participant,alias=[participant,subject,str(d.get("origine") or ident)+" / "+subject],
                doi=d["doi"] if version==d["version"] else None, licence=d["licence"], fichiers=files)
    if passage.lower().endswith(".vhdr"):
        verifier_reserve(plan)
        with nemar.ouvrir(nemar.url_source(ident,version,passage),{"Range":"bytes=0-262143"}) as src:
            header=src.read(262144).decode("utf-8-sig",errors="replace")
        for line in header.splitlines():
            key,sep,name=line.partition("=")
            if sep and key.strip().lower() in ("datafile","markerfile"):
                name=name.strip()
                if "/" in name or "\\" in name:
                    raise ValueError("Référence BrainVision extérieure à la séance.")
                dest=str(nemar.chemin_sur(str(Path(passage).parent/name)))
                if dest not in index:
                    raise ValueError("Fichier compagnon absent du manifeste · "+name)
                if index[dest] not in files:
                    files.append(index[dest])
    return plan


def ident_nemar(plan):
    return hashlib.sha256(json.dumps([plan["etude"],plan["version"],plan["passage"]]).encode()).hexdigest()[:32]


def creer(plan):
    verifier_reserve(plan)
    ident=ident_nemar(plan) if plan["catalogue"]=="NEMAR" else uuid.uuid4().hex
    folder=IMPORTS/ident
    folder.mkdir(parents=True,exist_ok=True)
    with exclusif(folder/"preparer.lock"):
        if not (folder/"plan.json").exists():
            (folder/"version/originaux").mkdir(parents=True,exist_ok=True)
            write(folder/"etat.json",dict(etat="Prêt",message="Prêt à importer.",recu=0))
            write(folder/"plan.json",dict(plan,id=ident,date=instant()))
    return ident


def etat(ident):
    folder=dossier(ident)
    s=read(folder/"etat.json")
    if s["etat"]=="En cours":
        try:
            with exclusif(folder/"travail.lock"):
                s=read(folder/"etat.json")
                if s["etat"]=="En cours":
                    s.update(etat="Interrompu",message="Le service a été interrompu. Reprenez cet import.")
        except ValueError:
            pass
    return s


def verifier_fichier(path, spec):
    taille=path.stat().st_size
    if spec.get("size") is not None and taille!=spec["size"]:
        raise ValueError("Taille différente du manifeste pour "+path.name)
    algo=(spec.get("checksum_algorithm") or "").lower()
    connu=algo in ("git","md5","sha1","sha256","sha512")
    local=hashlib.sha256()
    officiel=hashlib.new("sha1" if algo=="git" else algo) if connu else None
    if algo=="git":
        officiel.update(f"blob {taille}\0".encode())
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(CHUNK),b""):
            local.update(chunk)
            if officiel:
                officiel.update(chunk)
    if officiel and spec.get("checksum") and officiel.hexdigest()!=spec["checksum"].lower():
        raise ValueError("Empreinte différente du manifeste pour "+path.name)
    return local.hexdigest()


def telecharger(plan, spec, dest, interrompu, progression):
    part=dest.with_name(dest.name+".axone-part")
    offset=part.stat().st_size if part.exists() else 0
    if spec.get("size") is None or offset!=spec["size"] or not part.exists():
        url=nemar.url_source(plan["etude"],plan["version"],spec["path"])
        with nemar.ouvrir(url,{"Range":f"bytes={offset}-"} if offset else {}) as src:
            reprise=offset and src.status==206
            if reprise and not src.headers.get("Content-Range","").startswith(f"bytes {offset}-"):
                raise ValueError("Le serveur ne confirme pas la plage de reprise.")
            with part.open("ab" if reprise else "wb") as out:
                while True:
                    if interrompu.exists():
                        raise ValueError("Import interrompu à votre demande.")
                    data=src.read(CHUNK)
                    if not data:
                        break
                    if shutil.disk_usage(dest.parent).free < len(data)+32*CHUNK:
                        raise ValueError("Espace disque insuffisant.")
                    out.write(data)
                    progression(out.tell())
    try:
        digest=verifier_fichier(part,spec)
    except ValueError:
        part.unlink(missing_ok=True)
        raise
    part.replace(dest)
    return digest


def importer(ident):
    folder=dossier(ident)
    plan=read(folder/"plan.json")
    source="acq-"+ident
    final=SOURCES/source
    def execute():
        try:
            with exclusif(folder/"travail.lock"):
                try:
                    if final.exists():
                        write(folder/"etat.json",dict(etat="Disponible",source=source,message="Séance disponible hors ligne."))
                        return
                    stop=folder/"arreter"
                    stop.unlink(missing_ok=True)
                    def statut(message,recu=0):
                        write(folder/"etat.json",dict(etat="En cours",message=message,recu=recu))
                    statut("Préparation des originaux…")
                    verifier_reserve(plan)
                    tmp=folder/"version"
                    hashes={}
                    acquis=0
                    requis=0
                    for f in plan["fichiers"]:
                        p=tmp/"originaux"/f["path"]
                        part=p.with_name(p.name+".axone-part")
                        if not p.is_file():
                            requis+=max(0,(f.get("size") or 0)-(part.stat().st_size if part.is_file() else 0))
                    if shutil.disk_usage(folder).free < requis+32*CHUNK:
                        raise ValueError("Espace insuffisant pour les originaux sélectionnés.")
                    for f in plan["fichiers"]:
                        if stop.exists():
                            raise ValueError("Import interrompu à votre demande.")
                        path=tmp/"originaux"/f["path"]
                        path.parent.mkdir(parents=True,exist_ok=True)
                        if path.is_file():
                            hashes[f["path"]]=verifier_fichier(path,f)
                        elif plan["catalogue"]=="NEMAR":
                            hashes[f["path"]]=telecharger(plan,f,path,stop,lambda n:statut(f["path"],acquis+n))
                        else:
                            raise ValueError("Fichier local manquant · "+f["path"])
                        acquis+=path.stat().st_size
                    verifier_reserve(plan,hashes.values())
                    statut("Indexation du signal par fenêtres avec MNE…",acquis)
                    write(tmp/"provenance.json",dict(plan,empreintes=hashes))
                    with (IMPORTS/"indexer.lock").open("a+b") as guard:
                        fcntl.flock(guard,fcntl.LOCK_EX)
                        if stop.exists():
                            raise ValueError("Import interrompu à votre demande.")
                        worker("lecture_classique.py",[tmp,source],folder,stop)
                    with lock():
                        verifier_reserve(plan,hashes.values())
                        if stop.exists():
                            raise ValueError("Import interrompu à votre demande.")
                        SOURCES.mkdir(exist_ok=True,parents=True)
                        tmp.rename(final)
                    write(folder/"etat.json",dict(etat="Disponible",source=source,message="Séance disponible hors ligne.",recu=acquis))
                except Exception as e:
                    write(folder/"etat.json",dict(etat="Interrompu",message=str(e)[:800],recu=read(folder/"etat.json").get("recu",0)))
        except ValueError:
            return
    threading.Thread(target=execute,name="axone-import-"+ident,daemon=True).start()
