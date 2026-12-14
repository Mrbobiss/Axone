"""Rejouer les cellules EEG du notebook figé, sans recherche de paramètres."""
import argparse
import json
import platform
from importlib.metadata import version
from pathlib import Path

import mne
import numpy as np
import torch
from sklearn.linear_model import RidgeClassifierCV
from sklearn.metrics import balanced_accuracy_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from experience import REVISION, STORE, dossier, empreinte, read


def audit(ident):
    from universal_brain import load_encoder, load_processor
    result = read(dossier(ident) / "resultat.json")
    assert result["mode"] == "tutoriel"
    meta = read(dossier(result["preparation"]) / "preparation.json")
    path = Path(meta["source"])
    assert empreinte(path) == result["sha256"]
    raw = mne.io.read_raw_fif(path, verbose=False)
    events = mne.find_events(raw, stim_channel="STI 014", verbose=False)
    events = events[np.isin(events[:, 2], [1, 2, 3, 4])]
    labels = events[:, 2] - 1
    onsets = (events[:, 0] - raw.first_samp) / raw.info["sfreq"]
    trials = result["predictions"]
    assert np.array_equal(events[:, 0], [p["id"] for p in trials])
    assert np.array_equal(labels, [p["vrai"] for p in trials])
    folds = StratifiedKFold(5, shuffle=True, random_state=0)
    held = [v for _, v in folds.split(onsets, labels)]
    assert all(all(trials[i]["lot"] == k for i in v) for k, v in enumerate(held))
    std_ridge = make_pipeline(StandardScaler(), RidgeClassifierCV(alphas=np.logspace(0, 6, 7)))
    # Rejouer l'appel public du notebook en une fois. Garder la révision locale
    # pour isoler le chemin d'exécution. joblib est borné par l'environnement.
    processor = load_processor("tiny", device="eeg", revision=REVISION)
    inputs = processor(path, starts=onsets, duration=1.)
    encoder = load_encoder("tiny", device="eeg", revision=REVISION).to("cpu")
    with torch.no_grad():
        encoded = encoder(**inputs)
    libraries = ["mne","numpy","torch","scipy","scikit-learn","universal-brain","neuralset","neuraltrain"]
    out = dict(notebook="8bb91c7dfe6336eb3839436aee4568d4b9bad0ed",
               fif=meta["sha256"], revision=REVISION, dimensions=list(encoded.shape),
               mode_entrainement=encoder.training, lots=[len(v) for v in held],
               processeur=str(processor.neuro), bibliotheques={k:version(k) for k in libraries},
               versions_archive={k:meta["environnement"].get(k) for k in libraries},
               python=platform.python_version(), resultats={})
    with np.load(STORE/"cache"/(result["cache"]+".npz")) as cache:
        for name, tensor in [("signal", inputs["x"]), ("tiny", encoded)]:
            x = tensor.flatten(1).numpy()
            pred = cross_val_predict(std_ridge, x, labels, cv=folds)
            scores = cross_val_score(std_ridge, x, labels, cv=folds)
            old = np.array([p["observe_"+name] for p in trials])
            out["resultats"][name] = dict(plis=scores.tolist(), moyenne=scores.mean(),
                bonnes_reponses=[int((pred[v]==labels[v]).sum()) for v in held],
                equilibre=balanced_accuracy_score(labels,pred), predictions_changees=int((pred!=old).sum()),
                ecart_max_caracteristiques=float(np.abs(x-cache[name]).max()),
                plis_archives=result["scores"]["observe_"+name]["exactitude_plis"])
    root = Path.home()/".cache/huggingface/hub/models--facebook--universal-brain-tiny/snapshots"/REVISION
    out["fichiers_tiny"] = {p.name:empreinte(p) for p in root.iterdir() if p.is_file()}
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("resultat")
    p.add_argument("sortie", type=Path)
    args = p.parse_args()
    torch.set_num_threads(2)
    result = audit(args.resultat)
    args.sortie.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(result["resultats"])
