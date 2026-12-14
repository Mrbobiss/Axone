"""Reconstruit les extraits hors ligne depuis les fichiers NWB et SWC fournis."""

import json
from pathlib import Path

import h5py
import numpy as np
from obtenir_allen import empreinte


DATA = Path(__file__).resolve().parents[1] / "donnees"
SPECIMEN = "464212183"
SWEEPS = (22, 27, 28, 30, 35)
OUTPUT_RATE = 20_000


def extract_sweep(nwb, number):
    name = f"Sweep_{number}"
    stim = nwb[f"stimulus/presentation/{name}"]
    resp = nwb[f"acquisition/timeseries/{name}"]
    rate = int(resp["starting_time"].attrs["rate"])
    assert rate == stim["starting_time"].attrs["rate"] and rate % OUTPUT_RATE == 0
    assert stim["aibs_stimulus_name"][()] == b"Long Square"
    assert stim["data"].attrs["unit"] == b"Amps" and resp["data"].attrs["unit"] == b"Volts"
    current = stim["data"][:].astype(float) * stim["data"].attrs["conversion"] * 1e12
    changes = np.flatnonzero(np.abs(np.diff(current)) > 0.1) + 1
    boundaries = np.r_[0, changes, len(current)]
    amplitude = float(stim["aibs_stimulus_amplitude_pa"][()])
    # Le long plateau est distinct de la brève impulsion de test de l'électrode.
    plateaus = [(a, b) for a, b in zip(boundaries[:-1], boundaries[1:])
                if abs(current[a] - amplitude) < 0.1 and b - a > rate // 2]
    (start, end), = plateaus
    margin = rate // 10
    stride = rate // OUTPUT_RATE
    window = slice(start - margin, end + margin, stride)
    voltage = resp["data"][window].astype(float) * resp["data"].attrs["conversion"] * 1e3
    current = np.round(current[window], 3)
    transitions = np.r_[0, np.flatnonzero(np.diff(current)) + 1]
    annotations = nwb[f"analysis/spike_times/{name}"][:]
    annotations = annotations[(annotations >= start / rate) & (annotations < end / rate)]
    return {
        "id": number, "amplitude": round(amplitude, 3), "rate": OUTPUT_RATE, "rawRate": rate,
        "on": margin // stride, "off": (end - start + margin) // stride,
        "rawStartIndex": int(start - margin), "publishedSpikes": len(annotations),
        "current": [[int(k), float(current[k])] for k in transitions],
        "voltage": np.round(voltage, 3).tolist(),
    }


def main():
    raw = DATA / f"allen-{SPECIMEN}.nwb"
    digest = empreinte(raw)
    with h5py.File(raw) as nwb:
        assert nwb["general/aibs_specimen_id"][()].decode() == SPECIMEN
        sweeps = [extract_sweep(nwb, n) for n in SWEEPS]
        cell_name = nwb["general/aibs_specimen_name"][()].decode()
    morphology = np.loadtxt(DATA / f"allen-{SPECIMEN}.swc")
    nodes = [[int(i), round(x, 3), round(y, 3), round(z, 3), round(r, 3), int(parent)]
             for i, _, x, y, z, r, parent in morphology]
    record = {"id": SPECIMEN, "name": cell_name, "sha256": digest, "sweeps": sweeps, "nodes": nodes}
    payload = json.dumps(record, separators=(",", ":"), allow_nan=False, default=int)
    out = DATA / "cellule.js"
    out.write_text("const Cellule = " + payload + ";\n"
                   "if (typeof module !== 'undefined') module.exports = Cellule;\n", encoding="utf-8")
    print(f"{len(sweeps)} essais, {len(nodes)} points anatomiques, {out.stat().st_size} octets")


if __name__ == "__main__":
    main()
