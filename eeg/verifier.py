"""Vérifie les prédictions conservées, les matrices et les frontières du test."""
import argparse
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scientifique"))
from eeg_service import dossier, read


def verifier(ident):
    result = read(dossier(ident) / "resultat.json")
    meta = read(dossier(result["preparation"]) / "preparation.json")
    labels = read(dossier(meta["id"]) / "etiquettes.json")
    trials = meta["essais"]
    predictions = result["predictions"]
    controlled = result["mode"] == "controle"
    expected = [i for i, t in enumerate(trials) if not controlled or not t["exclusion"]]
    assert [p["index"] for p in predictions] == expected
    assert len({p["id"] for p in predictions}) == len(expected)
    assert result["sha256"] == meta["sha256"] and result["revision"] == meta["revision"]
    for k in range(5):
        test = [p for p in predictions if p["lot"] == k]
        assert test and {p["vrai"] for p in test} == set(range(4))
        if controlled:
            assert Counter(p["temoin"] for p in test) == Counter(p["vrai"] for p in test)
        for p in test:
            t = trials[p["index"]]
            assert p["vrai"] == labels[p["index"]] and p["id"] == t["id"]
            if controlled:
                # Intervalles [début, fin[ contenus dans des blocs disjoints.
                assert t["bloc"] == k and meta["bornes"][k] <= t["debut"] < t["fin"] <= meta["bornes"][k+1]
                assert (t["fin"] - t["debut"] - 1) / meta["fs"] < 0.5
    for name, score in result["scores"].items():
        counts = [[0 for _ in range(4)] for _ in range(4)]
        target = "temoin" if name.startswith("permute") else "vrai"
        for p in predictions:
            counts[p[target]][p[name]] += 1
        assert counts == score["confusion"]
        accuracy = sum(row[i]/sum(row) for i, row in enumerate(counts))/4
        assert abs(accuracy - score["equilibre"]) < 1e-10
    stable = json.dumps(predictions, sort_keys=True, separators=(",", ":")).encode()
    return dict(mode=result["mode"], essais=len(expected), sha256_fif=meta["sha256"],
                revision_tiny=meta["revision"], sha256_code=meta["code"], c=result["c"],
                ressources=result["ressources"], reutilise=result["reutilise"], scores=result["scores"],
                sha256_predictions=hashlib.sha256(stable).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("calculs", nargs="+")
    args = parser.parse_args()
    print(json.dumps([verifier(i) for i in args.calculs], indent=2, ensure_ascii=False))
