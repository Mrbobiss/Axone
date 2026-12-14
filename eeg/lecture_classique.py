"""Indexation par fenêtres d'un enregistrement, sans encodeur ni apprentissage."""
import hashlib
import json
import shutil
import sys
import warnings
from pathlib import Path

import mne
import numpy as np
from mne_bids import get_bids_path_from_fname, read_raw_bids


def lire(root, path):
    extension=path.suffix.lower()
    if extension==".vhdr":
        # Les références internes doivent rester dans le dossier sélectionné.
        for filename in [path,*path.parent.glob("*.vmrk")]:
            with filename.open("rb") as stream:
                header=stream.read(262144).decode("latin1")
            for line in header.splitlines():
                if line.partition("=")[0].strip().lower() in ("datafile","markerfile"):
                    name=line.partition("=")[2].strip()
                    if not name or Path(name).name!=name or "\\" in name or ":" in name or not (filename.parent/name).is_file():
                        raise ValueError("Fichier compagnon BrainVision absent ou extérieur à la sélection.")
    if extension==".fif":
        return mne.io.read_raw_fif(path,preload=False,verbose=False)
    if (root/"dataset_description.json").is_file() and "eeg" in path.relative_to(root).parts[:-1]:
        bids=get_bids_path_from_fname(path,check=False).update(root=root)
        return read_raw_bids(bids,verbose=False)
    readers={".edf":mne.io.read_raw_edf,".bdf":mne.io.read_raw_bdf,".vhdr":mne.io.read_raw_brainvision,
             ".set":mne.io.read_raw_eeglab}
    return readers[extension](path,preload=False,verbose=False)


def indexer(folder,ident):
    plan=json.loads((folder/"provenance.json").read_text())
    root=folder/"originaux"
    with warnings.catch_warnings(record=True) as alertes:
        warnings.simplefilter("always")
        raw=lire(root,root/plan["passage"])
    try:
        # Conserver les libellés natifs, y compris les annotations non numériques.
        ev,classes=mne.events_from_annotations(raw,event_id=None,verbose=False)
        labels={str(v):k for k,v in classes.items()}
        if not len(ev) and "stim" in raw.get_channel_types():
            ev=mne.find_events(raw,shortest_event=1,verbose=False)
            labels={str(int(c)):"Code "+str(int(c)) for c in np.unique(ev[:,2])}
        evs=[dict(sample=int(t-raw.first_samp),code=int(c)) for t,_,c in ev if 0<=t-raw.first_samp<raw.n_times]
        if "eeg" not in raw.get_channel_types():
            raise ValueError("La sélection ne contient aucune voie déclarée EEG.")
        raw.pick("eeg",exclude=[])
        fs=float(raw.info["sfreq"])
        n=int(raw.n_times)
        canaux=raw.ch_names
        if shutil.disk_usage(folder).free < n*(4*len(canaux)+1)+32*1024**2:
            raise ValueError("Espace disque insuffisant pour l’index de tensions.")
        positions=[None]*len(canaux)
        montage=raw.get_montage()
        if montage and montage.get_positions()["coord_frame"]=="head":
            coords=montage.get_positions()["ch_pos"]
            positions=[(p*1000).tolist() if p is not None and np.isfinite(p).all() and np.linalg.norm(p)>0 else None
                       for p in (coords.get(ch) for ch in canaux)]
        data=np.lib.format.open_memmap(folder/"signal.npy","w+",dtype="<f4",shape=(n,len(canaux)))
        bad=np.lib.format.open_memmap(folder/"invalides.npy","w+",dtype=bool,shape=(n,))
        step=max(1,min(16384,1000000//len(canaux)))
        for start in range(0,n,step):
            stop=min(n,start+step)
            data[start:stop]=raw.get_data(start=start,stop=stop,units="uV").T
            bad[start:stop]=~np.isfinite(raw.get_data(start=start,stop=stop,reject_by_annotation="NaN")).all(axis=0)
        data.flush()
        bad.flush()
        stamp=hashlib.sha256(json.dumps(plan["empreintes"],sort_keys=True).encode()).hexdigest()
        manifest=dict(id=ident,titre=plan["titre"]+" · "+Path(plan["passage"]).stem,participant=plan["participant"],
                      sha256=plan["empreintes"][plan["passage"]],description_sha256=stamp,premier=int(raw.first_samp),
                      fs=fs,n=n,canaux=canaux,mauvais=raw.info["bads"],mm=positions,classes=labels,questions={},
                      autres={},stimuli=[],evenements=evs,unite="µV",peau=False,
                      indexeur={"version":1,"mne":mne.__version__},
                      repere="head" if any(p is not None for p in positions) else None,tiny=False,
                      avertissements=list(dict.fromkeys(str(a.message) for a in alertes))[:15],
                      provenance={k:v for k,v in plan.items() if k not in ("fichiers","empreintes")})
        (folder/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,allow_nan=False))
        (folder/"tete.json").write_text("null")
    finally:
        raw.close()


if __name__=="__main__":
    folder=Path(sys.argv[1])
    try:
        indexer(folder,sys.argv[2])
    except Exception as e:
        (folder.parent/"erreur.txt").write_text("Lecture MNE impossible · "+str(e))
        raise
