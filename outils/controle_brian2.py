"""Vérification indépendante des paramètres initiaux par Brian2 et RK4."""

import json
from pathlib import Path

import brian2 as b
import numpy as np


ROOT = Path(__file__).resolve().parents[1]
b.prefs.codegen.target = "numpy"
b.defaultclock.dt = 0.025 * b.ms
payload = (ROOT / "donnees/cellule.js").read_text(encoding="utf-8").splitlines()[0]
cell = json.loads(payload.removeprefix("const Cellule = ").removesuffix(";"))
sweeps = cell["sweeps"]
rate = sweeps[0]["rate"]
current = np.zeros((len(sweeps[0]["voltage"]), len(sweeps)))
for col, sweep in enumerate(sweeps):
    assert sweep["rate"] == rate and len(sweep["voltage"]) == len(current)
    for k, amplitude in sweep["current"]:
        current[k:, col] = amplitude
stimulus = b.TimedArray(current * b.pA, dt=b.second / rate)
equations = """
dv/dt = (stimulus(t,i)/area - gNa*m**3*h*(v-50*mV) - gK*n**4*(v+77*mV) - gL*(v+54.387*mV))/Cm : volt
dm/dt = am*(1-m)-bm*m : 1
dh/dt = ah*(1-h)-bh*h : 1
dn/dt = an*(1-n)-bn*n : 1
am = 1/exprel(-(v+40*mV)/(10*mV))/ms : Hz
bm = 4*exp(-(v+65*mV)/(18*mV))/ms : Hz
ah = 0.07*exp(-(v+65*mV)/(20*mV))/ms : Hz
bh = 1/(1+exp(-(v+35*mV)/(10*mV)))/ms : Hz
an = 0.1/exprel(-(v+55*mV)/(10*mV))/ms : Hz
bn = 0.125*exp(-(v+65*mV)/(80*mV))/ms : Hz
"""
unit = b.msiemens / b.cm**2
params = {"area": 1600 * b.umetre**2, "gNa": 120 * unit, "gK": 36 * unit,
          "gL": 0.3 * unit, "Cm": 1 * b.ufarad / b.cm**2, "stimulus": stimulus}
cells = b.NeuronGroup(len(sweeps), equations, method="rk4", namespace=params)
cells.v = -65 * b.mV
cells.m, cells.h, cells.n = "am/(am+bm)", "ah/(ah+bh)", "an/(an+bn)"
monitor = b.StateMonitor(cells, "v", record=True, dt=b.second / rate)
b.Network(cells, monitor).run(len(current) * b.second / rate)
rows = []
for col, sweep in enumerate(sweeps):
    v = np.asarray(monitor.v[col] / b.mV)
    indices = np.flatnonzero((v[:-1] < 0) & (v[1:] >= 0)) + 1
    indices = indices[(indices >= sweep["on"]) & (indices < sweep["off"])]
    times = (indices - 1 - sweep["on"] - v[indices-1] / (v[indices] - v[indices-1])) * 1000 / rate
    rows.append({"id": sweep["id"], "count": len(times), "firstMs": float(times[0]) if len(times) else None})
reference = {"engine": "Brian2", "version": b.__version__, "method": "RK4", "dtMs": 0.025,
             "model": "HH-1.0", "sha256": cell["sha256"],
             "params": {"area": 1600, "sodium": 120, "potassium": 36, "leak": 0.3}, "rows": rows}
(ROOT / "donnees/controle-brian2.json").write_text(json.dumps(reference, indent=2) + "\n", encoding="utf-8")
print(rows)
