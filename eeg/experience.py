"""Expérience EEG Axone. Exécution dans le Python indépendant, sur CPU."""
import hashlib
import json
import math
import os
import platform
import resource
import sys
import time
import traceback
from collections import Counter
from importlib.metadata import distributions
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scientifique"))
from eeg_service import CLASSES, REVISION, STORE, dossier, instant, read, write


def empreinte(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def ressources(start):
    return dict(secondes=round(time.monotonic() - start, 2),
                pic_mio=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1))


def etape(info, message):
    info["message"] = message
    write(dossier(info["id"]) / "etat.json", info)


def source_eeg():
    import mne
    local = os.environ.get("AXONE_EEG_FIF")
    if local:
        path = Path(local).expanduser()
    else:
        path = mne.datasets.sample.data_path(update_path=False) / "MEG/sample/sample_audvis_raw.fif"
    if not path.is_file():
        raise FileNotFoundError(f"Enregistrement MNE Sample introuvable ({path}).")
    return path.resolve()


def processeur():
    from universal_brain import load_processor
    processor = load_processor("tiny", device="eeg", revision=REVISION)
    processor.neuro.mne_cpus = 1
    return processor


def encodeur():
    from universal_brain import load_encoder
    return load_encoder("tiny", device="eeg", revision=REVISION).cpu().eval()


def encoder(model, inputs, batch=4):
    import torch
    parts = []
    with torch.inference_mode():
        for start in range(0, len(inputs["x"]), batch):
            small = {k: inputs[k][start:start + batch] for k in ("x", "channel_positions")}
            tokens = model(**small)
            if tokens.ndim != 3 or tokens.shape[0] != len(small["x"]) or not tokens.isfinite().all():
                raise ValueError("Dimensions ou valeurs inattendues à la sortie de Tiny.")
            parts.append(tokens.cpu())
    return torch.cat(parts)


def preparer(info, start):
    import mne
    import numpy as np
    etape(info, "Recherche de MNE Sample dans le cache et téléchargement si nécessaire…")
    path = source_eeg()
    raw = mne.io.read_raw_fif(path, verbose=False)
    fs = float(raw.info["sfreq"])
    events = mne.find_events(raw, stim_channel="STI 014", verbose=False)
    # La sélection des électrodes suit exactement raw.pick(['eeg']) du processeur.
    eeg = raw.copy().pick(["eeg"])
    channels = eeg.ch_names
    folder = dossier(info["id"])
    trials, labels, curves = [], [], []
    others = Counter()
    width = math.ceil(fs * 0.5)
    offsets = np.rint(np.arange(-100, 1000, 5) * fs / 1000).astype(int)
    # La fin de MNE Sample contient une longue période sans présentation.
    # Les bornes utilisent les instants des présentations, indépendamment de leur classe.
    targets = events[np.isin(events[:, 2], [1, 2, 3, 4]), 0] - raw.first_samp
    if not len(targets):
        raise ValueError("Aucune présentation cible dans cet enregistrement.")
    boundaries = np.linspace(targets[0], min(raw.n_times, targets[-1] + width), 6, dtype=int)
    sensory = events[np.isin(events[:, 2], [1, 2, 3, 4, 5]), 0] - raw.first_samp
    for sample, _, code in events:
        if code not in (1, 2, 3, 4):
            others[str(code)] += 1
            continue
        begin = int(sample - raw.first_samp)
        if begin < 0 or begin + math.ceil(fs) > raw.n_times:
            others["fenêtre du tutoriel incomplète"] += 1
            continue
        block = int(np.searchsorted(boundaries[1:], begin, side="right"))
        stop = begin + width
        reason = ""
        if stop > boundaries[block + 1]:
            reason = "frontière temporelle"
        elif np.any((sensory > begin) & (sensory < stop)):
            reason = "autre stimulus dans la fenêtre"
        elif not np.isfinite(eeg.get_data(start=begin, stop=stop, reject_by_annotation="NaN")).all():
            reason = "annotation ou valeur manquante"
        trials.append(dict(id=int(sample), debut=begin, fin=stop, bloc=block, exclusion=reason))
        labels.append(int(code - 1))
        # Aperçu seul, en µV, avec l'origine du temps à la présentation.
        points = np.clip(begin + offsets, 0, raw.n_times - 1)
        chunk = eeg.get_data(start=int(points.min()), stop=int(points.max()) + 1)
        curves.append((chunk[:, points - points.min()] * 1e6).astype("float32"))
    if len(set(labels)) != 4:
        raise ValueError("Les quatre événements de MNE Sample sont nécessaires.")
    np.save(folder / "courbes.npy", np.stack(curves))
    write(folder / "etiquettes.json", labels)
    etape(info, "Vérification de Tiny sur un extrait EEG de huit secondes…")
    tiny = encodeur()
    inputs = processeur()(path, starts=[0.0], duration=8.0)
    if inputs["x"].shape[1] != len(channels):
        raise ValueError("Nombre de positions EEG incompatible avec le montage.")
    tokens = encoder(tiny, inputs, batch=1)
    positions = inputs["channel_positions"][0].numpy()
    np.save(folder / "positions.npy", positions)
    env = {d.metadata["Name"]: d.version for d in distributions() if d.metadata["Name"]}
    meta = dict(id=info["id"], source=str(path), sha256=empreinte(path), revision=REVISION,
                python=platform.python_version(), environnement=env, code=empreinte(Path(__file__)),
                fs=fs, canaux=channels, mauvais=eeg.info["bads"], autres=dict(others), essais=trials,
                effectifs=np.bincount(labels, minlength=4).tolist(), bornes=boundaries.tolist(),
                extrait=list(tokens.shape), ressources=ressources(start))
    write(folder / "preparation.json", meta)
    write(STORE / "preparation.json", info["id"])
    return f"{len(trials)} essais préparés. Le test de huit secondes a produit des valeurs finies."


def fenetre_controlee(values, fs):
    """Anti-repliement, interpolation à 200 Hz, centrage et échelle par essai et capteur."""
    import numpy as np
    from scipy.signal import butter, sosfiltfilt
    filtered = sosfiltfilt(butter(4, 75, fs=fs, output="sos"), values, axis=-1, padtype="odd")
    native = np.arange(values.shape[-1]) / fs
    grid = np.arange(100) / 200
    if grid[-1] > native[-1]:
        raise ValueError("Fenêtre source trop courte pour le bloc de 100 points.")
    resampled = np.stack([np.interp(grid, native, row) for row in filtered])
    q25, median, q75 = np.percentile(resampled, [25, 50, 75], axis=1, keepdims=True)
    scaled = (resampled - median) / np.where(q75 > q25, q75 - q25, 1)
    return np.clip(scaled, -20, 20).astype("float32")


def features(info, meta, indices, split):
    import mne
    import numpy as np
    import torch
    folder = dossier(meta["id"])
    path = Path(meta["source"])
    if empreinte(path) != meta["sha256"]:
        raise ValueError("Le fichier EEG a changé. Préparez à nouveau les données.")
    if meta["revision"] != REVISION or meta["code"] != empreinte(Path(__file__)):
        raise ValueError("Le code ou les poids ont changé depuis la préparation. Préparez à nouveau.")
    versions = {d.metadata["Name"]: d.version for d in distributions() if d.metadata["Name"]}
    if versions != meta["environnement"] or platform.python_version() != meta["python"]:
        raise ValueError("L’environnement a changé depuis la préparation. Préparez à nouveau.")
    signature = json.dumps([meta["sha256"], meta["code"], meta["revision"], versions, info["mode"],
                            indices.tolist(), split.tolist()], sort_keys=True).encode()
    key = hashlib.sha256(signature).hexdigest()
    cache = STORE / "cache"
    cache.mkdir(exist_ok=True)
    file = cache / (key + ".npz")
    if file.exists():
        with np.load(file) as arrays:
            return arrays["signal"], arrays["tiny"], key, True
    tiny = encodeur()
    if info["mode"] == "tutoriel":
        starts = [meta["essais"][i]["debut"] / meta["fs"] for i in indices]
        inputs = processeur()(path, starts=starts, duration=1.0)
    else:
        eeg = mne.io.read_raw_fif(path, verbose=False).pick(["eeg"])
        if eeg.ch_names != meta["canaux"]:
            raise ValueError("L’ordre des canaux a changé.")
        good = [i for i, name in enumerate(eeg.ch_names) if name not in meta["mauvais"]]
        positions = torch.from_numpy(np.load(folder / "positions.npy")[good])
        windows = []
        for idx in indices:
            t = meta["essais"][idx]
            v = eeg.get_data(picks=good, start=t["debut"], stop=t["fin"])
            windows.append(fenetre_controlee(v, meta["fs"]))
        inputs = dict(x=torch.from_numpy(np.stack(windows)),
                      channel_positions=positions.expand(len(windows), -1, -1))
    etape(info, "Encodage EEG sur CPU, par lots de quatre essais…")
    tokens = encoder(tiny, inputs)
    signal = inputs["x"].flatten(1).numpy()
    embedded = tokens.flatten(1).numpy()
    tmp = file.with_suffix(".tmp.npz")
    np.savez(tmp, signal=signal, tiny=embedded)
    os.replace(tmp, file)
    return signal, embedded, key, False


def comparer(info, start):
    import numpy as np
    from sklearn.linear_model import LogisticRegression, RidgeClassifierCV
    from sklearn.metrics import balanced_accuracy_score, confusion_matrix
    from sklearn.model_selection import StratifiedKFold
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    meta = read(dossier(info["preparation"]) / "preparation.json")
    tutorial = info["mode"] == "tutoriel"
    indices = np.array([i for i, t in enumerate(meta["essais"]) if tutorial or not t["exclusion"]])
    y = np.array(read(dossier(meta["id"]) / "etiquettes.json"))[indices]
    split = np.array([meta["essais"][i]["bloc"] for i in indices])
    if tutorial:
        for k, (_, test) in enumerate(StratifiedKFold(5, shuffle=True, random_state=0).split(indices, y)):
            split[test] = k
    elif any(len(set(y[split == k])) != 4 for k in range(5)):
        raise ValueError("Un bloc temporel ne contient pas les quatre classes.")
    etape(info, "Vérification de l’empreinte et préparation des fenêtres EEG…")
    signal, tiny, key, reused = features(info, meta, indices, split)
    targets = {"observe": y}
    if not tutorial:
        rng = np.random.default_rng(0)
        shuffled = y.copy()
        for k in range(5):
            shuffled[split == k] = rng.permutation(y[split == k])
        targets["permute"] = shuffled
    scores, predictions = {}, {}
    for control, target in targets.items():
        for method, x in (("signal", signal), ("tiny", tiny)):
            name = control + "_" + method
            pred = np.full(len(y), -1)
            folds = []
            for k in range(5):
                etape(info, f"Ajustement {method}, {control} · lot réservé {k + 1}/5…")
                test = split == k
                estimator = (RidgeClassifierCV(alphas=np.logspace(0, 6, 7)) if tutorial else
                             LogisticRegression(C=info["c"], solver="lbfgs", max_iter=1000))
                model = make_pipeline(StandardScaler(), estimator)
                model.fit(x[~test], target[~test])
                pred[test] = model.predict(x[test])
                folds.append(float(np.mean(pred[test] == target[test])))
            scores[name] = dict(equilibre=float(balanced_accuracy_score(target, pred)),
                                exactitude_plis=folds, moyenne_plis=float(np.mean(folds)),
                                confusion=confusion_matrix(target, pred, labels=range(4)).tolist())
            predictions[name] = pred.tolist()
    records = [dict(index=int(i), id=meta["essais"][i]["id"], lot=int(split[j]), vrai=int(y[j]),
                    temoin=int(targets["permute"][j]) if not tutorial else None,
                    **{name: pred[j] for name, pred in predictions.items()}) for j, i in enumerate(indices)]
    score = scores["observe_tiny"]["equilibre"]
    baseline = scores["observe_signal"]["equilibre"]
    summary = (f"{len(y)} essais d’une personne. Réussite moyenne par classe : "
               f"EEG simple {baseline:.1%}, Tiny {score:.1%}.")
    result = dict(id=info["id"], mode=info["mode"], preparation=meta["id"], parent=info["parent"],
                  resume=summary, predictions=records, scores=scores, classes=CLASSES, c=info["c"],
                  graine=0, revision=REVISION, code=meta["code"], sha256=meta["sha256"], cache=key,
                  reutilise=reused, ressources=ressources(start), date=instant())
    write(dossier(info["id"]) / "resultat.json", result)
    return summary


def main(ident):
    info = read(dossier(ident) / "etat.json")
    start = time.monotonic()
    try:
        import torch
        torch.set_num_threads(2)
        message = preparer(info, start) if info["mode"] == "preparer" else comparer(info, start)
        info.update(etat="termine", message=message)
    except Exception as err:
        traceback.print_exc()
        info.update(etat="erreur", message=f"{type(err).__name__} · {err}")
    info.update(fin=instant(), ressources=ressources(start))
    write(dossier(ident) / "etat.json", info)
    return 0 if info["etat"] == "termine" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
