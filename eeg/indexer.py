"""Construire un enregistrement de développement depuis un FIF et une description."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import mne
import numpy as np
from mne.io.constants import FIFF
from mne.transforms import apply_trans, invert_transform

from experience import source_eeg, empreinte
from eeg_protocole import SOURCES, RESERVE, manifeste, source_path
from eeg_service import lock, read, write


def sample_spec():
    raw = source_eeg()
    root = raw.parents[2]
    return dict(id="mne-sample", titre="MNE Sample · audio-visuel", participant="MNE Sample / sample",
                fichier=str(raw), marqueur="STI 014", peau=str(root/"subjects/sample/bem/sample-outer-skin-5120.surf"),
                transformation=str(raw.parent/"sample_audvis_raw-trans.fif"),
                classes={"1":"Son gauche","2":"Son droit","3":"Damier gauche","4":"Damier droit"},
                questions={"quatre":{"titre":"Quatre stimulations","codes":[1,2,3,4]},
                           "audition":{"titre":"Audition · gauche ou droite","codes":[1,2]},
                           "vision":{"titre":"Vision · gauche ou droite","codes":[3,4]}},
                autres={"5":"Visage cible","32":"Bouton"}, stimuli=[1,2,3,4,5])


def peau(spec):
    if not spec.get("peau"):
        return None
    xyz, faces = mne.read_surface(spec["peau"])
    trans = mne.read_trans(spec["transformation"])
    if trans["from"] == FIFF.FIFFV_COORD_HEAD:
        trans = invert_transform(trans)
    if (trans["from"], trans["to"]) != (FIFF.FIFFV_COORD_MRI, FIFF.FIFFV_COORD_HEAD):
        raise ValueError("Transformation IRM vers tête attendue.")
    return dict(mm=np.round(apply_trans(trans, xyz/1000)*1000,3).tolist(), triangles=faces.tolist(),
                sha256_surface=empreinte(Path(spec["peau"])), sha256_trans=empreinte(Path(spec["transformation"])))


def indexer(spec):
    source = Path(spec["fichier"]).expanduser()
    dest = source_path(spec["id"])
    digest = empreinte(source)
    if any(r["sha256"] == digest or r["participant"].casefold() == spec["participant"].strip().casefold()
           for r in map(read, RESERVE.glob("*/fiche.json"))):
        raise ValueError("Ce fichier ou ce participant figure dans la réserve indépendante.")
    if dest.exists():
        existing = manifeste(spec["id"])
        if existing["sha256"] != digest or existing["description_sha256"] != signature(spec):
            raise ValueError("Cette version existe. Choisissez un nouvel identifiant de source.")
        return existing
    raw = mne.io.read_raw_fif(source, verbose=False)
    fs = float(raw.info["sfreq"])
    if fs <= 150:
        raise ValueError("Le traitement actuel à 75 Hz nécessite une acquisition au-dessus de 150 Hz.")
    events = mne.find_events(raw, stim_channel=spec["marqueur"], verbose=False)
    eeg = raw.copy().pick(["eeg"])
    montage = eeg.get_montage()
    if montage is None or montage.get_positions()["coord_frame"] != "head":
        raise ValueError("Montage EEG en coordonnées tête nécessaire.")
    locs = np.array([montage.get_positions()["ch_pos"][ch] for ch in eeg.ch_names])
    if not np.isfinite(locs).all() or np.any(np.linalg.norm(locs, axis=1)==0):
        raise ValueError("Le montage contient une position inconnue.")
    if any(len(set(q["codes"]))<2 or any(str(c) not in spec["classes"] for c in q["codes"]) for q in spec["questions"].values()):
        raise ValueError("Une question doit désigner au moins deux classes connues.")
    SOURCES.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=SOURCES) as work:
        folder = Path(work)/"version"
        folder.mkdir()
        # Positions Tiny dans l'ordre des canaux et le repère du processeur officiel.
        from experience import processeur
        positions = processeur()(source, starts=[0.0], duration=0.5)["channel_positions"][0].numpy()
        if positions.shape != locs.shape:
            raise ValueError("Correspondance des positions de Tiny invalide.")
        np.save(folder/"positions.npy",positions)
        samples = np.lib.format.open_memmap(folder/"signal.npy", mode="w+", dtype="<f4",
                                             shape=(int(eeg.n_times),len(eeg.ch_names)))
        invalid = np.zeros(eeg.n_times, dtype=bool)
        for i in range(0,eeg.n_times,12000):
            end = min(i+12000,eeg.n_times)
            part = eeg.get_data(start=i,stop=end,units="uV").T
            samples[i:end] = part
            marked = eeg.get_data(start=i,stop=end,reject_by_annotation="NaN")
            invalid[i:end] = ~np.isfinite(marked).all(axis=0)
        samples.flush()
        del samples
        np.save(folder/"invalides.npy",invalid)
        skin = peau(spec)
        write(folder/"tete.json",skin)
        event_list = [dict(sample=int(t-raw.first_samp),code=int(c)) for t,_,c in events]
        data = dict(id=spec["id"],titre=spec["titre"],participant=spec["participant"],fs=fs,
                    sha256=digest,description_sha256=signature(spec),premier=int(raw.first_samp),
                    n=int(raw.n_times),canaux=eeg.ch_names,mauvais=eeg.info["bads"],mm=(locs*1000).tolist(),
                    classes=spec["classes"],questions=spec["questions"],autres=spec.get("autres",{}),
                    stimuli=spec["stimuli"],evenements=event_list,peau=bool(skin),unite="µV",repere="head")
        write(folder/"manifest.json",data)
        folder.rename(dest)
        return data


def signature(spec):
    return hashlib.sha256(json.dumps(spec,sort_keys=True).encode()).hexdigest()


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--description",type=Path)
    args=p.parse_args()
    spec=read(args.description) if args.description else sample_spec()
    with lock():
        print(indexer(spec)["titre"])
