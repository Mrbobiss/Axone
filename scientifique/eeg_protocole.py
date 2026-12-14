"""Paramètres du nouvel atelier. Aucune dépendance au modèle Tiny."""
from pathlib import Path
import json
import re

from eeg_service import STORE

SOURCES = STORE / "sources"
RESERVE = STORE / "reserve"
FACTEURS = ("fenetre", "canaux", "question", "temoin")
SAMPLE = "mne-sample"


def source_path(key):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", key):
        raise ValueError("Identifiant de source invalide.")
    return SOURCES / key


def manifeste(key):
    path = source_path(key) / "manifest.json"
    if not path.is_file():
        raise ValueError("Préparez d’abord cet enregistrement dans l’atelier.")
    return json.loads(path.read_text())


def valider(config, parent=None):
    if not isinstance(config, dict):
        raise ValueError("Protocole manquant.")
    source = manifeste(config["source"])
    if source.get("tiny") is False:
        raise ValueError("Cette acquisition est ouverte aux instruments classiques. Tiny n’y a pas été préparé.")
    hypothesis = str(config.get("hypothese", "")).strip()
    if not 6 <= len(hypothesis) <= 1500:
        raise ValueError("Écrivez votre hypothèse avant de lancer le calcul (6 à 1 500 caractères).")
    window = config.get("fenetre")
    if not isinstance(window, list) or len(window) != 2 or any(type(t) != int for t in window):
        raise ValueError("La fenêtre est définie par deux temps entiers en ms.")
    start, stop = window
    if not (-500 <= start < stop <= 1000 and 100 <= stop-start <= 500 and (stop-start)%5 == 0):
        raise ValueError("Durée attendue de 100 à 500 ms, par pas de 5 ms, entre −500 et +1 000 ms.")
    selected = config.get("canaux")
    if not isinstance(selected, list) or not selected or any(type(c)!=int or not 0<=c<len(source["canaux"]) for c in selected):
        raise ValueError("Sélectionnez au moins une électrode du montage.")
    selected = sorted(set(selected))
    if config.get("question") not in source["questions"] or type(config.get("temoin")) != bool:
        raise ValueError("Question ou témoin invalide.")
    clean = dict(source=source["id"], hypothese=hypothesis, fenetre=window, canaux=selected,
                 question=config["question"], temoin=config["temoin"])
    if parent:
        if clean["source"] != parent["source"] or sum(clean[k]!=parent[k] for k in FACTEURS)>1:
            raise ValueError("Une copie conserve la source et permet de modifier un seul facteur expérimental.")
    return clean
