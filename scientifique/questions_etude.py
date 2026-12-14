"""Questions proposées à partir des annotations publiées, sans lire les tensions."""
import csv
import io
import json
import math
from collections import Counter, defaultdict
from pathlib import PurePosixPath

import catalogue_nemar as nemar

LIMITE = 8 * 1024**2


def rang(path):
    p = PurePosixPath(path)
    return len(p.parts), len(nemar.entites(path))


def bilan(plan, lire):
    fichiers = [f["path"] for f in plan["fichiers"]]
    tables = sorted((p for p in fichiers if PurePosixPath(p).name.split("_")[-1] == "events.tsv"), key=rang)
    docs = sorted((p for p in fichiers if PurePosixPath(p).name.split("_")[-1] == "events.json"), key=rang)
    resultat = dict(table=None, dictionnaires=[], marqueurs=[], total=0, ignores=0, message="")
    if not tables:
        return dict(resultat, message="Aucun tableau d’événements BIDS pour cette acquisition. Le fichier EEG peut contenir des marqueurs internes, visibles après import.")
    if len(tables)>1 and rang(tables[-1])==rang(tables[-2]):
        return dict(resultat, message="Plusieurs tableaux de même priorité correspondent à la séance. Vérifiez la documentation avant d’attribuer un sens aux événements.")
    resultat["table"]=tables[-1]
    niveaux=defaultdict(dict)
    priorites={}
    for path in docs:
        obj=json.loads(lire(path))
        if not isinstance(obj,dict):
            raise ValueError("Le dictionnaire des événements est illisible.")
        for cle in ("trial_type","stim_type","value"):
            champ=obj.get(cle)
            if isinstance(champ,dict) and isinstance(champ.get("Levels"),dict):
                for k,v in champ["Levels"].items():
                    if not isinstance(v,str):
                        continue
                    if priorites.get((cle,k))==rang(path) and niveaux[cle].get(k)!=v:
                        raise ValueError("Deux dictionnaires de même priorité donnent des légendes différentes pour "+k+".")
                    niveaux[cle][k]=v
                    priorites[cle,k]=rang(path)
        resultat["dictionnaires"].append(path)
    reader=csv.DictReader(io.StringIO(lire(tables[-1])),delimiter="\t")
    if "onset" not in (reader.fieldnames or []):
        raise ValueError("La table ne contient pas la colonne temporelle onset.")
    counts=Counter()
    for row in reader:
        resultat["total"]+=1
        val=(row.get("value") or "").strip()
        label=(row.get("trial_type",row.get("stim_type")) or "").strip()
        val="" if val.casefold() in ("n/a","nan") else val
        label="" if label.casefold() in ("n/a","nan") else label
        try:
            date=float(row["onset"])
        except (TypeError,ValueError):
            date=math.nan
        if not (val or label) or not math.isfinite(date):
            resultat["ignores"]+=1
            continue
        counts[val,label]+=1
    for (val,label),n in counts.most_common(100):
        colonne="trial_type" if "trial_type" in reader.fieldnames else "stim_type"
        sens=niveaux[colonne].get(label) or niveaux["value"].get(val)
        if not sens and label and not label.replace(".","",1).isdigit():
            sens=label
        resultat["marqueurs"].append(dict(code=val or label,condition=label,libelle=sens,effectif=n))
    resultat["distincts"]=len(counts)
    return resultat


def distant(plan):
    tailles={f["path"]:f.get("size") for f in plan["fichiers"]}
    restant=LIMITE
    def lire(p):
        nonlocal restant
        if (tailles[p] or 0)>restant:
            raise ValueError("Les annotations dépassent la limite de lecture en ligne de 8 Mio.")
        with nemar.ouvrir(nemar.url_source(plan["etude"],plan["version"],p),{}) as src:
            buf=src.read(restant+1)
        if len(buf)>restant:
            raise ValueError("Annotations trop volumineuses pour la lecture en ligne.")
        restant-=len(buf)
        return buf.decode("utf-8-sig")
    return bilan(plan,lire)
