"""Passages EEG annotés et brouillons liés, dans le carnet SQLite local."""
import json
from contextlib import closing
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StrictInt
from typing import Literal

from carnet_local import ouvrir
from eeg_api import origine
from eeg_protocole import manifeste


router = APIRouter(prefix="/api/eeg/observations")


class Vue(BaseModel):
    mode: Literal["individuel", "multi"]
    voies: list[StrictInt]
    sonde: StrictInt
    debut_vue: StrictInt
    echelle: Literal[10, 25, 50, 100, 250, 500]
    duree: Literal[0.25, 0.5, 1, 2, 5, 10]
    gain: Literal[5, 10, 25, 50, 100, 250, 500]
    centrer: bool


class Observation(BaseModel):
    id: UUID
    source: str = Field(max_length=63)
    sha256: str = Field(max_length=64)
    description_sha256: str = Field(max_length=64)
    debut: StrictInt
    fin: StrictInt
    evenement: StrictInt | None = None  # index dans le manifeste versionné
    vue: Vue
    texte: str = Field(min_length=1, max_length=4000)
    interpretation: str = Field(default="", max_length=4000)


class Brouillon(BaseModel):
    revision: int = Field(ge=0)
    titre: str = Field(min_length=1, max_length=140)
    hypothese: str = Field(default="", max_length=1500)
    portee: Literal["passage", "evenement"]
    canaux: list[StrictInt]


def connexion():
    db = ouvrir()
    db.execute("""CREATE TABLE IF NOT EXISTS observations_eeg (
        id TEXT PRIMARY KEY, date TEXT NOT NULL, note TEXT NOT NULL,
        brouillon TEXT, revision INTEGER NOT NULL DEFAULT 0)""")
    return db


def verifier_voies(indices, total):
    if len(set(indices)) != len(indices) or any(i < 0 or i >= total for i in indices):
        raise HTTPException(422, "Une voie ne correspond pas au montage.")


def fiche(ligne):
    ident, date, note, draft, revision = ligne
    return dict(id=ident, date=date, **json.loads(note),
                brouillon=json.loads(draft) if draft else None, revision=revision)


def lire(db, ident):
    ligne = db.execute("SELECT id,date,note,brouillon,revision FROM observations_eeg WHERE id=?",
                       (str(ident),)).fetchone()
    if ligne is None:
        raise HTTPException(404, "Observation EEG introuvable.")
    return fiche(ligne)


@router.get("")
def liste():
    with closing(connexion()) as db:
        return [fiche(row) for row in db.execute(
            "SELECT id,date,note,brouillon,revision FROM observations_eeg ORDER BY date DESC,id")]


@router.get("/{ident}")
def detail(ident: UUID):
    with closing(connexion()) as db:
        return lire(db, ident)


@router.post("", status_code=201)
def enregistrer(note: Observation, request: Request):
    origine(request)
    try:
        m = manifeste(note.source)
    except (ValueError, FileNotFoundError) as err:
        raise HTTPException(404, "La source de développement est indisponible.") from err
    if (note.sha256, note.description_sha256) != (m["sha256"], m["description_sha256"]):
        raise HTTPException(409, "La version de cet enregistrement a changé.")
    if not note.texte.strip() or not 0 <= note.debut < note.fin <= m["n"]:
        raise HTTPException(422, "Indiquez une observation et un intervalle valide.")
    vue = note.vue
    total = len(m["canaux"])
    verifier_voies(vue.voies, total)
    if not vue.voies or not 0 <= vue.sonde < total or not 0 <= vue.debut_vue < m["n"]:
        raise HTTPException(422, "Vue du passage invalide.")
    event = None
    if note.evenement is not None:
        if not 0 <= note.evenement < len(m["evenements"]):
            raise HTTPException(422, "Marqueur inconnu.")
        event = m["evenements"][note.evenement]
    contenu = dict(source=m["id"], acquisition=m["titre"], participant=m["participant"],
                   sha256=m["sha256"], description_sha256=m["description_sha256"], fs=m["fs"],
                   premier=m["premier"], montage=m["canaux"], debut=note.debut, fin=note.fin,
                   evenement=event, vue=vue.model_dump(), texte=note.texte.strip(),
                   interpretation=note.interpretation.strip())
    ident = str(note.id)
    payload = json.dumps(contenu, ensure_ascii=False)
    with closing(connexion()) as db, db:
        db.execute("INSERT OR IGNORE INTO observations_eeg (id,date,note) VALUES (?,?,?)",
                   (ident, datetime.now(timezone.utc).isoformat(), payload))
        existing = lire(db, ident)
        if any(existing[k] != v for k, v in contenu.items()):
            raise HTTPException(409, "Cet identifiant désigne déjà une autre observation.")
    return {"id": ident}


@router.post("/{ident}/brouillon")
def sauvegarder(ident: UUID, draft: Brouillon, request: Request):
    origine(request)
    with closing(connexion()) as db, db:
        note = lire(db, ident)
        verifier_voies(draft.canaux, len(note["montage"]))
        if not draft.titre.strip() or draft.portee == "evenement" and note["evenement"] is None:
            raise HTTPException(422, "Vérifiez le titre et le marqueur de référence.")
        data = draft.model_dump(exclude={"revision"})
        data["titre"] = data["titre"].strip()
        cursor = db.execute(
            "UPDATE observations_eeg SET brouillon=?, revision=revision+1 WHERE id=? AND revision=?",
            (json.dumps(data, ensure_ascii=False), str(ident), draft.revision))
        if cursor.rowcount != 1:
            raise HTTPException(409, "Une autre fenêtre a modifié ce brouillon. Rouvrez sa dernière version.")
        return {"id": str(ident), "revision": draft.revision + 1}
