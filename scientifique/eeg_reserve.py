"""Dépôt opaque sous empreinte. Seules les métadonnées sont exposées dans Axone."""
import hashlib
import tempfile
from pathlib import Path

from eeg_protocole import RESERVE, SOURCES
from eeg_service import instant, lock, read, write


def deposer(stream, nom, participant, origine, md5_attendu=None):
    if not participant.strip() or not origine.strip():
        raise ValueError("Indiquez le participant et la provenance.")
    RESERVE.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=RESERVE) as temp:
        staging=Path(temp)/"depot"
        staging.mkdir()
        sha, md5 = hashlib.sha256(), hashlib.md5(usedforsecurity=False)
        with (staging/"donnees").open("xb") as dest:
            for chunk in iter(lambda: stream.read(1024*1024),b""):
                dest.write(chunk)
                sha.update(chunk)
                md5.update(chunk)
            taille=dest.tell()
        if not taille or (md5_attendu and md5.hexdigest()!=md5_attendu):
            raise ValueError("Le fichier est vide ou son empreinte officielle diffère.")
        key=sha.hexdigest()
        with lock():
            for path in SOURCES.glob("*/manifest.json"):
                m=read(path)
                provenance=m.get("provenance") or {}
                noms={str(n).strip().casefold() for n in [m["participant"],*provenance.get("alias",[])]}
                empreintes={m["sha256"]}
                origine_locale=path.with_name("provenance.json")
                if origine_locale.is_file():
                    empreintes.update(read(origine_locale).get("empreintes",{}).values())
                if key in empreintes or participant.strip().casefold() in noms:
                    raise ValueError("Fichier ou participant déjà utilisé en développement.")
            folder=RESERVE/key
            if folder.exists():
                return read(folder/"fiche.json")
            meta=dict(nom=Path(nom).name,participant=participant.strip(),origine=origine.strip(),
                      octets=taille,sha256=key,date=instant())
            write(staging/"fiche.json",meta)
            staging.rename(folder)
            return meta
