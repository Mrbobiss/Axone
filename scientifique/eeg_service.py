"""Ordonnanceur EEG local, utilisable depuis FastAPI et en ligne de commande."""
import argparse
import fcntl
import json
import os
import re
import subprocess
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STORE = Path(os.environ.get("AXONE_CARNET_DIR", ROOT / "stockage-local")) / "eeg"
PYTHON = Path(os.environ.get("AXONE_UBM_PYTHON", Path.home() / ".venvs/axone-ubm/bin/python"))
MODES = ("preparer", "tutoriel", "controle")
CLASSES = ["Son à gauche", "Son à droite", "Damier à gauche", "Damier à droite"]
REVISION = "ff11aae548ba58e318f041e2aed581ee69f85383"
EXEMPLES = ROOT / "docs" / "atelier-eeg"


def resultat_atelier(ident):
    if not re.fullmatch(r"[a-f0-9]{32}", ident or ""):
        raise ValueError("Identifiant de calcul invalide.")
    local = STORE / ident / "resultat.json"
    return read(local if local.is_file() else EXEMPLES / (ident + ".json"))


def archives():
    items = {a["id"]: a for a in map(read, STORE.glob("*/archive.json"))}
    for path in EXEMPLES.glob("*.json"):
        if path.stem not in items:
            r = read(path)
            items[r["id"]] = dict(id=r["id"], mode="atelier", date=r["date"], resume=r["resume"],
                                  hypothese=r["config"]["hypothese"], source=r["source"])
    return sorted(items.values(), key=lambda a:a["date"], reverse=True)


def instant():
    return datetime.now(timezone.utc).isoformat()


def write(path, data):
    tmp = path.with_name(path.name + "." + uuid.uuid4().hex)
    tmp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    os.replace(tmp, path)


def read(path):
    # Sur un volume Windows monté dans WSL, un renommage peut être brièvement
    # invisible à un autre processus même après la publication par os.replace.
    for delay in (0.02, 0.05, 0.1, None):
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            if delay is None:
                raise
            time.sleep(delay)


def dossier(ident):
    if not re.fullmatch(r"[a-f0-9]{32}", ident or ""):
        raise ValueError("Identifiant de calcul invalide.")
    folder = STORE / ident
    if not folder.is_dir():
        raise ValueError("Calcul introuvable.")
    return folder


def lock():
    STORE.mkdir(exist_ok=True, parents=True)
    stream = (STORE / "calcul.lock").open("a+")
    try:
        fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        stream.close()
        raise ValueError("Un calcul EEG est déjà en cours.") from None
    return stream


def latest(pointer_name="dernier.json"):
    pointer = STORE / pointer_name
    if not pointer.exists():
        return None
    info = read(dossier(read(pointer)) / "etat.json")
    if info["etat"] == "calcul":
        try:
            with lock():
                # Relire sous verrou pour observer la fin publiée par le processus.
                info = read(dossier(read(pointer)) / "etat.json")
                if info["etat"] == "calcul":
                    info.update(etat="erreur", message="Processus interrompu. Relancez cette étape.")
                    write(dossier(info["id"]) / "etat.json", info)
        except ValueError:
            pass
    return info


def start(mode, prep="", c=1.0, parent="", config=None):
    atelier = mode in ("atelier", "indexer")
    if mode not in (*MODES, "atelier", "indexer") or c not in (0.1, 1.0, 10.0):
        raise ValueError("Choisissez un protocole et un réglage proposés.")
    if not PYTHON.is_file():
        raise ValueError("Python EEG manque. Sous Ubuntu, exécutez bash eeg/installer.sh dans le dépôt.")
    if not atelier and mode != "preparer" and not (dossier(prep) / "preparation.json").is_file():
        raise ValueError("Préparez les données avant de comparer.")
    if mode == "atelier":
        from eeg_protocole import valider
        original = resultat_atelier(parent) if parent else {}
        if parent and original.get("mode") != "atelier":
            raise ValueError("Origine incompatible avec l’atelier.")
        config = valider(config, original.get("config"))
    elif parent:
        original = read(dossier(parent) / "resultat.json")
        if original["preparation"] != prep or original["mode"] != mode:
            raise ValueError("La copie doit conserver le protocole et les données de son origine.")
    with lock() as lease:
        ident = uuid.uuid4().hex
        folder = STORE / ident
        folder.mkdir()
        info = dict(id=ident, mode=mode, preparation=prep, c=c, parent=parent, debut=instant(),
                    etat="calcul", message="Démarrage du processus EEG…")
        if atelier:
            info["config"] = config
        write(folder / "etat.json", info)
        env = dict(os.environ, OMP_NUM_THREADS="2", OPENBLAS_NUM_THREADS="2",
                   MKL_NUM_THREADS="2", LOKY_MAX_CPU_COUNT="2", MPLBACKEND="Agg")
        with (folder / "journal.txt").open("w") as log:
            worker = "atelier.py" if atelier else "experience.py"
            process = subprocess.Popen([str(PYTHON), str(ROOT / "eeg" / worker), ident],
                                       cwd=ROOT, env=env, pass_fds=(lease.fileno(),),
                                       stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        write(STORE / ("atelier-dernier.json" if atelier else "dernier.json"), ident)
    return ident, process


def archive(ident):
    folder = dossier(ident)
    result = read(folder / "resultat.json")
    marker = folder / "archive.json"
    if not marker.exists():
        item = dict(id=ident, mode=result["mode"], date=instant(), resume=result["resume"])
        if result["mode"] == "atelier":
            item.update(hypothese=result["config"]["hypothese"],source=result["source"])
        write(marker,item)
    return read(marker)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Expérience Axone « Son ou image ? »")
    parser.add_argument("mode", choices=MODES)
    parser.add_argument("--preparation", default="")
    parser.add_argument("--c", type=float, default=1.0)
    parser.add_argument("--enregistrer", action="store_true")
    args = parser.parse_args()
    ident, proc = start(args.mode, args.preparation, args.c)
    print(ident, flush=True)
    status = proc.wait()
    print(read(dossier(ident) / "etat.json")["message"])
    if status == 0 and args.enregistrer and args.mode != "preparer":
        archive(ident)
    sys.exit(status)
