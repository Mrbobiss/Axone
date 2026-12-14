"""Catalogue public NEMAR. Une sélection désigne un fichier EEG et une version immuable."""
import json
import re
from functools import lru_cache
from pathlib import PurePosixPath as Chemin
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

API = "https://api.nemar.org"
DATA = "https://data.nemar.org"
FORMAT = {".edf", ".bdf", ".vhdr", ".set", ".fif"}
ID = re.compile(r"(?:nm|on)[0-9]{6}")
VERSION = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+")
MO = 1024**2


def identifiant(texte):
    match = re.fullmatch(r"(?:https://(?:www\.)?nemar\.org/dataset/)?((?:nm|on)\d{6})/?", texte.strip(), re.I)
    return match.group(1).lower() if match else None


def verifier_id(ident):
    if not ID.fullmatch(ident):
        raise ValueError("Identifiant NEMAR attendu, par exemple on000117.")


def ouvrir(url, headers=None):
    return urlopen(Request(url, headers={"User-Agent":"Axone-laboratoire/1", **(headers or {})}), timeout=30)


def lire_json(url, maximum=32*MO):
    with ouvrir(url) as r:
        data = r.read(maximum+1)
    if len(data)>maximum:
        raise ValueError("Le catalogue dépasse la taille prise en charge pour cette requête.")
    return json.loads(data)


def etude(ident):
    verifier_id(ident)
    data = lire_json(API+"/datasets/"+ident)["dataset"]
    if data.get("withdrawn_at"):
        raise ValueError("Cette étude a été retirée du catalogue.")
    return dict(id=ident, nom=data["name"], original=data.get("description") or data.get("readme"),
                version=data.get("latest_version"), doi=data.get("latest_version_doi") or data.get("concept_doi"),
                licence=data.get("license"), participants=data.get("subject_count") or data.get("participants"),
                seances=data.get("sessions_count"), taches=data.get("tasks"), modalites=data.get("modalities"),
                capteurs=data.get("n_channels"), hz=data.get("sampling_frequency"), taille=data.get("file_size"),
                reference=data.get("eeg_reference"), origine=data.get("source_id"))


def rechercher(termes, eeg=True):
    resultat = {}
    for terme in termes[:5] or [""]:
        ident = identifiant(terme)
        if ident:
            return [etude(ident)]
        if "://" in terme:
            raise ValueError("Saisissez un lien vers une fiche nemar.org/dataset/ ou des mots-clés.")
        if terme:
            url = API+"/datasets/search?"+urlencode({"q":terme,"limit":35})
            rows = lire_json(url).get("results",[])
        else:
            params={"limit":35}
            if eeg:
                params["modality"]="eeg"
            rows = lire_json(API+"/datasets?"+urlencode(params)).get("datasets",[])
        for row in rows:
            key=row.get("dataset_id") or row.get("id")
            mods=row.get("modalities") or ""
            if not isinstance(key,str) or not ID.fullmatch(key):
                continue
            if eeg and "eeg" not in re.findall(r"[a-z]+",str(mods).lower()):
                continue
            resultat.setdefault(key,dict(id=key,nom=row.get("name") or key,modalites=mods,taches=row.get("tasks")))
    return list(resultat.values())


def chemin_sur(path):
    if (not isinstance(path,str) or len(path)>1000 or path.startswith("/") or "\\" in path
            or any(t in ("",".","..") or ":" in t or any(ord(c)<32 for c in t) for t in path.split("/"))):
        raise ValueError("Chemin de fichier invalide.")
    return Chemin(path)


def url_source(ident, version, path):
    verifier_id(ident)
    if not VERSION.fullmatch(version):
        raise ValueError("Cette étude ne fournit pas de version publiée exploitable.")
    return f"{DATA}/{ident}/{version}/"+quote(str(chemin_sur(path)),safe="/")


@lru_cache(maxsize=6)
def manifeste(ident,version):
    data=lire_json(url_source(ident,version,"manifest.json"),64*MO)
    rows=data if isinstance(data,list) else data["files"]
    return {str(chemin_sur(f["path"])):{k:f.get(k) for k in ("path","size","checksum","checksum_algorithm")} for f in rows}


def entites(p):
    return dict(x.split("-",1) for x in Chemin(p).name.split(".")[0].split("_") if "-" in x)


def passages(files):
    return [p for p in files if Chemin(p).suffix.lower() in FORMAT and "/eeg/" in p
            and p.startswith("sub-") and Chemin(p).stem.endswith("_eeg")]


def selection(files, path):
    if path not in passages(files):
        raise ValueError("Ce passage EEG ne figure pas dans cette version.")
    raw=Chemin(path)
    chosen=entites(path)
    def inclure(p):
        f=Chemin(p)
        if f==raw or p in ("dataset_description.json","participants.tsv","participants.json","README","README.md","LICENSE","CHANGES"):
            return True
        if f.parent not in (raw.parent, *raw.parent.parents):
            return False
        if f.suffix.lower() in (".eeg",".vmrk",".fdt",".dat"):
            return f.stem==raw.stem and f.parent==raw.parent
        if f.suffix not in (".json",".tsv"):
            return False
        genre=f.stem.split("_")[-1]
        if genre not in ("channels","events","eeg","electrodes","coordsystem","scans","sessions"):
            return False
        return all(chosen.get(k)==v or k=="space" and genre in ("coordsystem","electrodes")
                   for k,v in entites(p).items())
    return [f for p,f in files.items() if inclure(p)]
