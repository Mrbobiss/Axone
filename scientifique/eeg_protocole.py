"""Paramètres du nouvel atelier. Aucune dépendance au modèle Tiny."""
from pathlib import Path
from collections import Counter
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
    m=json.loads(path.read_text())
    if m.get("provenance") and key.startswith("acq-"):
        counts=Counter(e["code"] for e in m["evenements"])
        m["decodage"]=[dict(id=k,nom=m["classes"][str(k)],effectif=v)
                       for k,v in counts.most_common() if str(k) in m["classes"] and v>=5]
    return m


def valider(config, parent=None):
    if not isinstance(config, dict):
        raise ValueError("Protocole manquant.")
    source = manifeste(config["source"])
    importe="decodage" in source
    if source.get("tiny") is False and not importe:
        raise ValueError("Cette acquisition est ouverte aux instruments classiques. Tiny n’y a pas été préparé.")
    hypothesis = str(config.get("hypothese", "")).strip()
    if not 6 <= len(hypothesis) <= 1500:
        raise ValueError("Écrivez votre hypothèse avant de lancer le calcul (6 à 1 500 caractères).")
    window = config.get("fenetre")
    if not isinstance(window, list) or len(window) != 2 or any(type(t) != int for t in window):
        raise ValueError("La fenêtre est définie par deux temps entiers en ms.")
    start, stop = window
    duree_max=1000 if importe else 500
    if not (-500 <= start < stop <= 1000 and 100 <= stop-start <= duree_max and (stop-start)%5 == 0):
        raise ValueError(f"Durée attendue de 100 à {duree_max} ms, par pas de 5 ms, entre −500 et +1 000 ms.")
    selected = config.get("canaux")
    if not isinstance(selected, list) or not selected or any(type(c)!=int or not 0<=c<len(source["canaux"]) for c in selected):
        raise ValueError("Sélectionnez au moins une électrode du montage.")
    selected = sorted(set(selected))
    question=config.get("question")
    question_valide=question=="marqueurs" if importe else question in source["questions"]
    if not question_valide or type(config.get("temoin")) != bool:
        raise ValueError("Question ou témoin invalide.")
    clean = dict(source=source["id"], hypothese=hypothesis, fenetre=window, canaux=selected,
                 question=config["question"], temoin=config["temoin"])
    if importe:
        codes=config.get("codes")
        permis={r["id"] for r in source["decodage"]}
        if not isinstance(codes,list) or len(codes)!=2 or any(type(c)!=int or c not in permis for c in codes) or codes[0]==codes[1]:
            raise ValueError("Sélectionnez deux marqueurs distincts, présents au moins cinq fois chacun.")
        if config.get("version_source")!=source["description_sha256"]:
            raise ValueError("Rouvrez cette version de la séance avant le calcul.")
        approx=config.get("montage_standard",False)
        if type(approx)!=bool or (not approx and any(source["mm"][i] is None for i in selected)):
            raise ValueError("Sélectionnez des voies de position connue ou autorisez le montage standard estimé.")
        if source["fs"]<=150:
            raise ValueError("Le filtre de ce protocole requiert une fréquence supérieure à 150 Hz.")
        effectif=sum(r["effectif"] for r in source["decodage"] if r["id"] in codes)
        if effectif*len(selected)*((stop-start+499)//500)*192>32_000_000:
            raise ValueError("Réduisez les voies ou la durée pour limiter la mémoire utilisée par Tiny.")
        clean.update(codes=sorted(codes),version_source=source["description_sha256"],montage_standard=approx)
    if parent:
        changements=sum(clean[k]!=parent[k] or k=="question" and clean.get("codes")!=parent.get("codes") for k in FACTEURS)
        if clean["source"] != parent["source"] or changements>1 or clean.get("montage_standard")!=parent.get("montage_standard"):
            raise ValueError("Une copie conserve la source et permet de modifier un seul facteur expérimental.")
    return clean
